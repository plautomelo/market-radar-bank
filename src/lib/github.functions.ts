import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: any; userId: string };

async function assertAdmin(ctx: Ctx) {
  const { data, error } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (error || !data) throw new Error("Apenas administradores podem executar coletas.");
}

function ghHeaders() {
  const token = process.env["GITHUB_TOKEN"];
  const h: Record<string, string> = {
    accept: "application/vnd.github.v3+json",
    "User-Agent": "CryptoRadar/1.0 (Windows NT 10.0; Win64; x64)",
  };
  if (token) {
    h["Authorization"] = `Bearer ${token}`;
  }
  return { headers: h, hasToken: Boolean(token) };
}

async function ghFetch(url: string): Promise<any> {
  const { headers } = ghHeaders();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 20000);
  try {
    const res = await fetch(url, { headers, signal: ctrl.signal });
    if (!res.ok) {
      if (res.status === 403 || res.status === 429) {
        throw new Error("Limite de taxa da API do GitHub atingido.");
      }
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

// Mapeamento automático dos repositórios oficiais dos maiores ativos do Top 100
const DEFAULT_REPOS: Record<string, string> = {
  BTC: "https://github.com/bitcoin/bitcoin",
  ETH: "https://github.com/ethereum/go-ethereum",
  SOL: "https://github.com/anza-xyz/agave",
  ADA: "https://github.com/IntersectMBO/cardano-node",
  AVAX: "https://github.com/ava-labs/avalanchego",
  POL: "https://github.com/maticnetwork/bor",
  LINK: "https://github.com/smartcontractkit/chainlink",
  UNI: "https://github.com/Uniswap/v3-core",
  DOT: "https://github.com/paritytech/polkadot-sdk",
  ATOM: "https://github.com/cosmos/cosmos-sdk",
  NEAR: "https://github.com/near/nearcore",
  FIL: "https://github.com/filecoin-project/lotus",
  APT: "https://github.com/aptos-labs/aptos-core",
  SUI: "https://github.com/MystenLabs/sui",
  ARB: "https://github.com/OffchainLabs/nitro",
  OP: "https://github.com/ethereum-optimism/optimism",
  AAVE: "https://github.com/aave/aave-v3-core",
  LDO: "https://github.com/lidofinance/lido-dao",
  MKR: "https://github.com/makerdao/dss",
  CRV: "https://github.com/curvefi/curve-contract",
};

export const testGitHub = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    try {
      const { hasToken } = ghHeaders();
      const r = await ghFetch("https://api.github.com/rate_limit");
      const ok = Boolean(r?.rate);
      const remaining = r?.rate?.remaining ?? 0;
      await supabaseAdmin
        .from("data_sources")
        .update({
          connection_status: ok ? "connected" : "degraded",
          last_checked_at: now,
          ...(ok ? { last_success_at: now, last_error_safe: null } : { last_error_safe: "Resposta inesperada" }),
        })
        .eq("provider", "github");
      return { ok, remaining, hasToken };
    } catch (e) {
      await supabaseAdmin
        .from("data_sources")
        .update({ connection_status: "error", last_checked_at: now, last_error_safe: (e as Error).message })
        .eq("provider", "github");
      return { ok: false, error: (e as Error).message };
    }
  });

export const syncGitHubDevelopment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { limit?: number }) => ({ limit: Math.min(Math.max(Number(d?.limit) || 20, 5), 50) }))
  .handler(async ({ context, data }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

    // --- Lock: impede execução simultânea ---
    const existing = await db
      .from("collection_runs")
      .select("id")
      .eq("source_provider", "github")
      .eq("execution_status", "running")
      .order("started_at", { ascending: false })
      .limit(1);
    if (existing?.data?.length) {
      return { status: "skipped", reason: "already_running" };
    }

    const { data: run } = await db
      .from("collection_runs")
      .insert({ source_provider: "github", data_domain: "development", execution_status: "running" })
      .select("id")
      .maybeSingle();
    const runId = run?.id ?? null;

    const stats = { found: 0, inserted: 0, updated: 0, skipped: 0, errors: 0 };
    const errors: string[] = [];

    try {
      const { data: assets } = await db.from("assets").select("id, symbol, name");
      const assetMap = new Map((assets ?? []).map((a: any) => [String(a.symbol).toUpperCase(), a]));

      const { data: profiles } = await db
        .from("project_profiles")
        .select("asset_id, social_links")
        .not("social_links", "is", null);

      const repoTargets: { assetId: string; repoUrl: string; assetName: string }[] = [];
      const seenUrls = new Set<string>();

      for (const p of profiles ?? []) {
        const gh = (p.social_links as any)?.github;
        if (typeof gh === "string" && gh.includes("github.com/") && !seenUrls.has(gh)) {
          seenUrls.add(gh);
          repoTargets.push({ assetId: p.asset_id, repoUrl: gh, assetName: "Ativo cadastrado" });
        }
      }

      for (const [sym, url] of Object.entries(DEFAULT_REPOS)) {
        if (!seenUrls.has(url) && assetMap.has(sym)) {
          seenUrls.add(url);
          const a = assetMap.get(sym);
          repoTargets.push({ assetId: a.id, repoUrl: url, assetName: a.name });
        }
      }

      const targetsToSync = repoTargets.slice(0, data.limit);
      stats.found = targetsToSync.length;

      const now = new Date().toISOString();

      for (const target of targetsToSync) {
        try {
          const match = target.repoUrl.match(/github\.com\/([^/]+)\/([^/?#]+)/);
          if (!match) {
            stats.skipped++;
            continue;
          }

          const owner = match[1];
          const repo = (match[2] ?? "").replace(/\.git$/, "");
          const apiUrl = `https://api.github.com/repos/${owner}/${repo}`;

          await new Promise((r) => setTimeout(r, 600));
          const repoData = await ghFetch(apiUrl);

          const { data: existingRepo } = await db
            .from("development_repositories")
            .select("id")
            .eq("repository_url", repoData.html_url || target.repoUrl)
            .maybeSingle();

          const { data: upRepo, error: upErr } = await db
            .from("development_repositories")
            .upsert(
              {
                asset_id: target.assetId,
                source_provider: "github",
                repository_name: repoData.name || repo,
                repository_owner: repoData.owner?.login || owner,
                repository_url: repoData.html_url || target.repoUrl,
                language: repoData.language || null,
              },
              { onConflict: "repository_url" }
            )
            .select("id")
            .single();

          if (upErr || !upRepo) throw new Error(upErr?.message || "falha ao gravar repositório");

          existingRepo ? stats.updated++ : stats.inserted++;

          await db.from("development_snapshots").insert({
            repository_id: upRepo.id,
            stars: typeof repoData.stargazers_count === "number" ? repoData.stargazers_count : null,
            forks: typeof repoData.forks_count === "number" ? repoData.forks_count : null,
            open_issues: typeof repoData.open_issues_count === "number" ? repoData.open_issues_count : null,
            commits_count: null,
            contributors_count: null,
            collected_at: now,
            source_provider: "github",
          });
        } catch (itemErr) {
          stats.errors++;
          if (errors.length < 5) errors.push(`${target.repoUrl}: ${(itemErr as Error).message}`);
        }
      }

      const status = stats.errors ? "partial" : "success";
      if (runId) {
        await db
          .from("collection_runs")
          .update({
            execution_status: status,
            finished_at: new Date().toISOString(),
            records_found: stats.found,
            records_inserted: stats.inserted,
            records_updated: stats.updated,
            records_skipped: stats.skipped,
            error_count: stats.errors,
            error_summary_safe: errors.join(" | ") || null,
          })
          .eq("id", runId);
      }

      await db
        .from("data_sources")
        .update({ connection_status: "connected", last_checked_at: now, last_success_at: now, last_error_safe: null })
        .eq("provider", "github");

      return { status, ...stats };
    } catch (e) {
      const msg = (e as Error).message;
      const now = new Date().toISOString();
      if (runId) {
        await db
          .from("collection_runs")
          .update({ execution_status: "error", finished_at: now, error_count: stats.errors + 1, error_summary_safe: msg })
          .eq("id", runId);
      }
      await db
        .from("data_sources")
        .update({ connection_status: "error", last_checked_at: now, last_error_safe: msg })
        .eq("provider", "github");
      return { status: "error", error: msg, ...stats };
    }
  });
