import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  maturityFromLaunch,
  nativeCanonicalKey,
  slugify,
  tokenCanonicalKey,
  type NetworkFamily,
} from "./identity";

type Ctx = { supabase: any; userId: string };

async function assertAdmin(ctx: Ctx) {
  const { data, error } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (error || !data) throw new Error("Apenas administradores podem executar coletas.");
}

function cgConfig() {
  const proKey = process.env["COINGECKO_PRO_API_KEY"];
  const envKey = process.env["COINGECKO_API_KEY"];
  const key = envKey || proKey || "";
  const isPro = Boolean(proKey || (envKey && (envKey.startsWith("CG-") ? false : envKey.length > 30)));
  const base = isPro ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";

  const headers: Record<string, string> = {
    accept: "application/json",
    "User-Agent": "CryptoRadar/1.0 (Mozilla/5.0; Windows NT 10.0; Win64; x64; AppleWebKit/537.36)",
  };

  if (key) {
    if (isPro) {
      headers["x-cg-pro-api-key"] = key;
    } else {
      headers["x-cg-demo-api-key"] = key;
    }
  }

  return {
    base,
    headers,
    key,
    hasKey: Boolean(key),
  };
}

async function cgFetch(path: string, attempts = 4): Promise<any> {
  const { base, headers, key } = cgConfig();
  const sep = path.includes("?") ? "&" : "?";
  const fullUrl = key ? `${base}${path}${sep}x_cg_demo_api_key=${encodeURIComponent(key)}` : `${base}${path}`;
  let lastErr = "erro desconhecido";
  for (let i = 0; i < attempts; i++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 20000);
    try {
      const res = await fetch(fullUrl, { headers, signal: ctrl.signal });
      if (res.ok) return await res.json();
      lastErr = `HTTP ${res.status}`;
      if (res.status === 429) {
        lastErr = "Limite de requisições da CoinGecko atingido (HTTP 429). Aguarde alguns segundos.";
        await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
      } else if (res.status === 403) {
        lastErr = "Acesso negado pela CoinGecko (HTTP 403).";
      }
      if (res.status !== 429 && res.status < 500) break;
    } catch (e) {
      lastErr = (e as Error).name === "AbortError" ? "tempo esgotado" : "falha de rede";
    } finally {
      clearTimeout(t);
    }
    await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
  }
  throw new Error(`CoinGecko indisponível (${lastErr})`);
}

async function sha256(obj: unknown) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(obj)));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const pct = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

export const testCoinGecko = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    try {
      const r = await cgFetch("/ping", 1);
      const ok = typeof r?.gecko_says === "string";
      await supabaseAdmin
        .from("data_sources")
        .update({
          connection_status: ok ? "connected" : "degraded",
          last_checked_at: now,
          ...(ok ? { last_success_at: now, last_error_safe: null } : { last_error_safe: "Resposta inesperada" }),
        })
        .eq("provider", "coingecko");
      return { ok, hasKey: cgConfig().hasKey };
    } catch (e) {
      await supabaseAdmin
        .from("data_sources")
        .update({ connection_status: "error", last_checked_at: now, last_error_safe: (e as Error).message })
        .eq("provider", "coingecko");
      return { ok: false, hasKey: cgConfig().hasKey, error: (e as Error).message };
    }
  });

export const syncCoinGecko = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { limit?: number }) => ({ limit: Math.min(Math.max(Number(d?.limit) || 100, 10), 250) }))
  .handler(async ({ context, data }) => {
    let runId: string | null = null;
    let dbInstance: any = null;
    try {
      const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
      dbInstance = db;
      const { data: run } = await db
        .from("collection_runs")
        .insert({ source_provider: "coingecko", data_domain: "market" })
        .select("id")
        .maybeSingle();
      if (run?.id) runId = run.id;
    } catch (e) {
      console.warn("Aviso ao iniciar registro de coleta:", (e as Error).message);
    }

    try {
      await assertAdmin(context as Ctx);
      const db = dbInstance ?? (await import("@/integrations/supabase/client.server")).supabaseAdmin;
      const stats = { found: 0, inserted: 0, updated: 0, skipped: 0, errors: 0 };
      const errors: string[] = [];
      try {
        // 1) Redes (asset platforms) - apenas atualiza se o banco ainda não tiver redes
        const { data: existingNets } = await db.from("networks").select("id, slug, network_family, native_asset_code");
        let nets = existingNets ?? [];
        if (nets.length < 5) {
          try {
            const platforms: any[] = await cgFetch("/asset_platforms", 2);
            const netRows = platforms
              .filter((p) => p?.id && p?.name)
              .map((p) => {
                const slug = slugify(String(p.id));
                const family: NetworkFamily = p.chain_identifier != null ? "evm" : slug === "solana" ? "solana" : "other";
                return {
                  name: String(p.name),
                  slug,
                  chain_id: p.chain_identifier != null ? String(p.chain_identifier) : null,
                  network_family: family,
                  native_asset_code: p.native_coin_id ? String(p.native_coin_id) : null,
                  address_format: family === "evm" ? "evm_hex" : family === "solana" ? "base58" : "unknown",
                };
              });
            for (let i = 0; i < netRows.length; i += 200) {
              await db.from("networks").upsert(netRows.slice(i, i + 200), { onConflict: "slug" });
            }
            const { data: refreshed } = await db.from("networks").select("id, slug, network_family, native_asset_code");
            nets = refreshed ?? nets;
          } catch (e) {
            console.warn("Aviso ao carregar plataformas:", (e as Error).message);
          }
        }
        const bySlug = new Map((nets ?? []).map((n: any) => [n.slug, n]));
        const nativeOwner = new Map<string, any>();
        for (const n of nets ?? []) {
          if (!n.native_asset_code) continue;
          const prev = nativeOwner.get(n.native_asset_code);
          if (!prev || n.slug === n.native_asset_code) nativeOwner.set(n.native_asset_code, n);
        }

      // 2) Mercado (Top 100)
      const markets: any[] = await cgFetch(
        `/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${data.limit}&page=1&price_change_percentage=24h,7d,30d`,
        4
      );

      // 3) Plataformas (opcional para associar contratos sem risco de quebrar a importação)
      let platformsById = new Map<string, Record<string, string>>();
      try {
        await new Promise((r) => setTimeout(r, 2000));
        const list: any[] = await cgFetch("/coins/list?include_platform=true", 2);
        platformsById = new Map((list ?? []).map((c: any) => [c.id, c.platforms ?? {}]));
      } catch (listErr) {
        console.warn("Aviso: lista de plataformas omitida:", (listErr as Error).message);
      }
      stats.found = markets.length;

      const { data: existingMaps } = await db
        .from("asset_provider_mappings")
        .select("provider_asset_id, asset_id")
        .eq("provider", "coingecko");
      const mapped = new Map<string, string>((existingMaps ?? []).map((m: any) => [m.provider_asset_id, m.asset_id]));
      const issues: any[] = [];

      for (const m of markets) {
        try {
          if (!m?.id || !m?.symbol || !m?.name) {
            stats.skipped++;
            continue;
          }
          let assetId: string | undefined = mapped.get(m.id);
          if (!assetId) {
            const native = nativeOwner.get(m.id);
            let row: any = null;
            if (native) {
              row = {
                canonical_key: nativeCanonicalKey(native.slug, m.id),
                network_id: native.id,
                asset_kind: "native",
                contract_address: null,
              };
            } else {
              const plats = Object.entries(platformsById.get(m.id) ?? {}).filter(
                ([k, v]) => k && typeof v === "string" && v.length > 0 && bySlug.has(slugify(k)),
              ) as [string, string][];
              plats.sort(([a], [b]) => (a === "ethereum" ? -1 : b === "ethereum" ? 1 : 0));
              const first = plats[0];
              if (first) {
                const net: any = bySlug.get(slugify(first[0]));
                const key = tokenCanonicalKey(net.slug, first[1], net.network_family);
                row = {
                  canonical_key: key,
                  network_id: net.id,
                  asset_kind: "token",
                  contract_address: key.split(":").slice(2).join(":"),
                };
              }
            }
            if (!row) {
              stats.skipped++;
              issues.push({
                entity_type: "provider_asset",
                entity_id: m.id,
                source_provider: "coingecko",
                issue_type: "missing_identity",
                severity: "medium",
                description: `${m.name} (${String(m.symbol).toUpperCase()}): sem rede nativa nem contrato identificável.`,
              });
              continue;
            }
            const { data: existing } = await db
              .from("assets")
              .select("id")
              .eq("canonical_key", row.canonical_key)
              .maybeSingle();
            const { data: up, error: upErr } = await db
              .from("assets")
              .upsert(
                { ...row, name: m.name, symbol: String(m.symbol).toUpperCase(), slug: slugify(m.id) },
                { onConflict: "canonical_key" },
              )
              .select("id")
              .single();
            if (upErr || !up) throw new Error("falha ao gravar ativo");
            assetId = up.id;
            existing ? stats.updated++ : stats.inserted++;
            await db.from("asset_provider_mappings").upsert(
              {
                asset_id: up.id,
                provider: "coingecko",
                provider_asset_id: m.id,
                provider_slug: m.id,
                source_url: `https://www.coingecko.com/en/coins/${m.id}`,
              },
              { onConflict: "provider,provider_asset_id", ignoreDuplicates: true },
            );
            mapped.set(m.id, up.id);
          }
          const obs = {
            asset_id: assetId,
            source_provider: "coingecko",
            provider_asset_id: m.id,
            price_usd: num(m.current_price),
            market_cap: num(m.market_cap),
            volume_24h: num(m.total_volume),
            circulating_supply: num(m.circulating_supply),
            total_supply: num(m.total_supply),
            max_supply: num(m.max_supply),
            price_change_24h: pct(m.price_change_percentage_24h_in_currency ?? m.price_change_percentage_24h),
            price_change_7d: pct(m.price_change_percentage_7d_in_currency),
            price_change_30d: pct(m.price_change_percentage_30d_in_currency),
            observed_at: m.last_updated ?? new Date().toISOString(),
            granularity: "snapshot",
            payload_hash: await sha256(m),
          };
          if (obs.price_usd == null) {
            issues.push({
              entity_type: "asset",
              entity_id: assetId,
              source_provider: "coingecko",
              issue_type: "missing_data",
              severity: "low",
              description: `${m.name}: preço ausente na fonte.`,
            });
          }
          await db
            .from("market_observations")
            .upsert(obs, { onConflict: "asset_id,source_provider,observed_at,granularity", ignoreDuplicates: true });
        } catch (e) {
          stats.errors++;
          if (errors.length < 5) errors.push(`${m?.id}: ${(e as Error).message}`);
        }
      }
      if (issues.length) await db.from("data_quality_issues").insert(issues);

      const status = stats.errors ? "partial" : "success";
      const now = new Date().toISOString();
      await db
        .from("collection_runs")
        .update({
          execution_status: status,
          finished_at: now,
          records_found: stats.found,
          records_inserted: stats.inserted,
          records_updated: stats.updated,
          records_skipped: stats.skipped,
          error_count: stats.errors,
          error_summary_safe: errors.join(" | ") || null,
        })
        .eq("id", runId!);
      await db
        .from("data_sources")
        .update({ connection_status: "connected", last_checked_at: now, last_success_at: now, last_error_safe: null })
        .eq("provider", "coingecko");
      return { status, ...stats };
    } catch (e) {
      const msg = (e as Error).message;
      const now = new Date().toISOString();
      if (db && runId) {
        await db
          .from("collection_runs")
          .update({ execution_status: "error", finished_at: now, error_count: stats.errors + 1, error_summary_safe: msg })
          .eq("id", runId);
      }
      if (db) {
        await db
          .from("data_sources")
          .update({ connection_status: "error", last_checked_at: now, last_error_safe: msg })
          .eq("provider", "coingecko");
      }
      return { status: "error", error: msg, ...stats };
    }
  } catch (outerErr) {
    const msg = (outerErr as Error).message;
    const now = new Date().toISOString();
    if (dbInstance && runId) {
      await dbInstance
        .from("collection_runs")
        .update({ execution_status: "error", finished_at: now, error_count: 1, error_summary_safe: msg })
        .eq("id", runId);
    }
    if (dbInstance) {
      await dbInstance
        .from("data_sources")
        .update({ connection_status: "error", last_checked_at: now, last_error_safe: msg })
        .eq("provider", "coingecko");
    }
    return { status: "error", error: msg, found: 0, inserted: 0, updated: 0, skipped: 0, errors: 1 };
  }
});

export const enrichAsset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { assetId: string }) => {
    if (!/^[0-9a-f-]{36}$/i.test(d?.assetId)) throw new Error("ID inválido");
    return d;
  })
  .handler(async ({ context, data }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: map } = await db
      .from("asset_provider_mappings")
      .select("provider_asset_id")
      .eq("asset_id", data.assetId)
      .eq("provider", "coingecko")
      .maybeSingle();
    if (!map) throw new Error("Ativo sem identificação CoinGecko.");
    const c = await cgFetch(
      `/coins/${encodeURIComponent(map.provider_asset_id)}?localization=false&tickers=false&market_data=false&community_data=false&developer_data=false`,
    );
    const desc = (c?.description?.pt || c?.description?.en || "").replace(/<[^>]+>/g, "").slice(0, 4000) || null;
    const website = c?.links?.homepage?.find((u: string) => u) ?? null;
    const launch = c?.genesis_date ?? null;
    const category = Array.isArray(c?.categories) ? c.categories.find((x: string) => x) ?? null : null;
    await db
      .from("assets")
      .update({ description: desc, website, launch_date: launch, category, maturity: maturityFromLaunch(launch) })
      .eq("id", data.assetId);
    const social: Record<string, string> = {};
    if (c?.links?.twitter_screen_name) social["twitter"] = `https://x.com/${c.links.twitter_screen_name}`;
    if (c?.links?.subreddit_url) social["reddit"] = c.links.subreddit_url;
    const gh = c?.links?.repos_url?.github?.filter((u: string) => u) ?? [];
    if (gh[0]) social["github"] = gh[0];
    await db.from("project_profiles").upsert(
      {
        asset_id: data.assetId,
        description: desc,
        website,
        whitepaper_url: c?.links?.whitepaper || null,
        documentation_url: null,
        social_links: social,
        source_provider: "coingecko",
        collected_at: new Date().toISOString(),
      },
      { onConflict: "asset_id,source_provider" },
    );
    return { ok: true };
  });