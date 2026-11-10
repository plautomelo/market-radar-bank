import "@tanstack/react-start/server-only";
// Internal collectors: reachable only through the authorized collection runner.

import {
  maturityFromLaunch,
  nativeCanonicalKey,
  slugify,
  tokenCanonicalKey,
  type NetworkFamily,
} from "./identity";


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

async function cgFetch(path: string, attempts = 1): Promise<any> {
  const { base, headers } = cgConfig();
  const fullUrl = `${base}${path}`;
  let lastErr = "erro desconhecido";
  for (let i = 0; i < attempts; i++) {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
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

async function cgSha256(obj: unknown) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(obj)));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const pct = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);


export async function collectCoinGecko(db: any, runId: string, data: { limit: number }) {

    const stats = { found: 0, inserted: 0, updated: 0, skipped: 0, errors: 0 };
    const errors: string[] = [];
    try {
      // 1) Redes (asset platforms) - apenas atualiza se o banco ainda não tiver redes
      const { data: existingNets } = await db.from("networks").select("id, slug, network_family, native_asset_code");
      let nets = existingNets ?? [];
      if (nets.length < 5) {
        try {
          const platforms: any[] = await cgFetch("/asset_platforms", 1);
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
        1
      );

      // 3) Plataformas (opcional para associar contratos sem risco de quebrar a importação)
      let platformsById = new Map<string, Record<string, string>>();
      try {
        const list: any[] = await cgFetch("/coins/list?include_platform=true", 1);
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
      const observations: any[] = [];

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
            payload_hash: await cgSha256(m),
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
          observations.push(obs);
        } catch (e) {
          stats.errors++;
          if (errors.length < 5) errors.push(`${m?.id}: ${(e as Error).message}`);
        }
      }
      if (observations.length) {
        const { error } = await db.from("market_observations").upsert(observations, { onConflict: "asset_id,source_provider,observed_at,granularity", ignoreDuplicates: true });
        if (error) throw new Error(error.message);
      }
      if (issues.length) {
        const { error } = await db.from("data_quality_issues").insert(issues);
        if (error) throw new Error(error.message);
      }

      const status = stats.errors ? "partial" : "success";
      const now = new Date().toISOString();
      if (runId) {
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
          .eq("id", runId);
      }
      await db
        .from("data_sources")
        .update({ connection_status: stats.errors ? "degraded" : "connected", last_checked_at: now, ...(stats.errors ? { last_error_safe: errors.join(" | ") } : { last_success_at: now, last_error_safe: null }) })
        .eq("provider", "coingecko");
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
        .eq("provider", "coingecko");
      return { status: "error", error: msg, ...stats };
    }

}

async function dlFetch(path: string): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(`https://api.llama.fi${path}`, {
      headers: {
        accept: "application/json",
        "User-Agent": "CryptoRadar/1.0 (Mozilla/5.0; Windows NT 10.0; Win64; x64)",
      },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function dlSha256(obj: unknown) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(obj)));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}


export async function collectDefiLlama(db: any, runId: string, data: { limit: number }) {

    const stats = { found: 0, inserted: 0, updated: 0, skipped: 0, linked: 0, errors: 0 };
    const errors: string[] = [];

    try {
      const protocols: any[] = await dlFetch("/protocols");
      if (!Array.isArray(protocols)) throw new Error("Resposta inesperada da DefiLlama");

      const sorted = protocols
        .filter((p) => p && typeof p.name === "string" && typeof p.tvl === "number" && p.tvl > 0)
        .sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0))
        .slice(0, data.limit);

      stats.found = sorted.length;

      const { data: mappings } = await db
        .from("asset_provider_mappings")
        .select("asset_id, provider_asset_id")
        .eq("provider", "coingecko");
      const assetByGeckoId = new Map((mappings ?? []).map((m: any) => [m.provider_asset_id?.toLowerCase(), m.asset_id]));

      const { data: existingProtocols } = await db
        .from("protocols")
        .select("id, provider_protocol_id")
        .eq("source_provider", "defillama");
      const protocolMap = new Map((existingProtocols ?? []).map((p: any) => [p.provider_protocol_id, p.id]));

      const now = new Date().toISOString();

      const rows = sorted.map((p) => ({
        name: String(p.name), slug: String(p.slug || p.name).toLowerCase().replace(/[^a-z0-9-]+/g, "-"),
        category: p.category ? String(p.category) : "DeFi",
        blockchain: p.chain || (Array.isArray(p.chains) ? p.chains[0] : null) || "Multi-Chain",
        website: p.url ? String(p.url) : null,
        description: p.description ? String(p.description).slice(0, 3000) : null,
        provider_protocol_id: String(p.id), source_provider: "defillama",
      }));
      const { data: saved, error: saveError } = await db.from("protocols").upsert(rows, { onConflict: "source_provider,provider_protocol_id" }).select("id,provider_protocol_id");
      if (saveError) throw new Error(saveError.message);
      const byId = new Map((saved ?? []).map((p: any) => [p.provider_protocol_id, p.id]));
      const snapshots: any[] = [];
      const links: any[] = [];
      for (const p of sorted) {
        const protocolId = byId.get(String(p.id));
        if (!protocolId) throw new Error("Protocolo não persistido");
        protocolMap.has(String(p.id)) ? stats.updated++ : stats.inserted++;
        snapshots.push({ protocol_id: protocolId, source_provider: "defillama", tvl_usd: p.tvl, fees_usd: null, revenue_usd: null, observed_at: now, payload_hash: await dlSha256({ id: p.id, tvl: p.tvl }) });
        const assetId = assetByGeckoId.get(String(p.gecko_id || "").toLowerCase());
        if (assetId) links.push({ protocol_id: protocolId, asset_id: assetId, relationship_type: "governance_token", source_provider: "defillama" });
      }
      if (snapshots.length) {
        const { error } = await db.from("protocol_snapshots").upsert(snapshots, { onConflict: "protocol_id,source_provider,observed_at", ignoreDuplicates: true });
        if (error) throw new Error(error.message);
      }
      if (links.length) {
        const { error } = await db.from("protocol_asset_links").upsert(links, { onConflict: "protocol_id,asset_id,relationship_type", ignoreDuplicates: true });
        if (error) throw new Error(error.message);
        stats.linked = links.length;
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
        .update({ connection_status: stats.errors ? "degraded" : "connected", last_checked_at: now, ...(stats.errors ? { last_error_safe: errors.join(" | ") } : { last_success_at: now, last_error_safe: null }) })
        .eq("provider", "defillama");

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
        .eq("provider", "defillama");
      return { status: "error", error: msg, ...stats };
    }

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
  const t = setTimeout(() => ctrl.abort(), 8000);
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


export async function collectGitHub(db: any, runId: string, data: { limit: number }) {

    const stats = { found: 0, inserted: 0, updated: 0, skipped: 0, errors: 0 };
    const errors: string[] = [];

    try {
      const { data: assets } = await db.from("assets").select("id, symbol, name");
      const assetMap = new Map<string, { id: string; name: string }>((assets ?? []).map((a: any) => [String(a.symbol).toUpperCase(), a]));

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
          if (!a) continue;
          repoTargets.push({ assetId: a.id, repoUrl: url, assetName: a.name });
        }
      }

      const targetsToSync = repoTargets.slice(0, data.limit);
      stats.found = targetsToSync.length;

      const now = new Date().toISOString();

      for (let offset = 0; offset < targetsToSync.length; offset += 4) {
        await Promise.all(targetsToSync.slice(offset, offset + 4).map(async (target) => {
        try {
          const match = target.repoUrl.match(/github\.com\/([^/]+)\/([^/?#]+)/);
          if (!match) {
            stats.skipped++;
            return;
          }

          const owner = match[1];
          const repo = (match[2] ?? "").replace(/\.git$/, "");
          const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner ?? "")}/${encodeURIComponent(repo)}`;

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

          const { error: snapshotError } = await db.from("development_snapshots").insert({
            repository_id: upRepo.id,
            stars: typeof repoData.stargazers_count === "number" ? repoData.stargazers_count : null,
            forks: typeof repoData.forks_count === "number" ? repoData.forks_count : null,
            open_issues: typeof repoData.open_issues_count === "number" ? repoData.open_issues_count : null,
            commits_count: null,
            contributors_count: null,
            collected_at: now,
            source_provider: "github",
          });
          if (snapshotError) throw new Error(snapshotError.message);
        } catch (itemErr) {
          stats.errors++;
          if (errors.length < 5) errors.push(`${target.repoUrl}: ${(itemErr as Error).message}`);
        }
        }));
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
        .update({ connection_status: stats.errors ? "degraded" : "connected", last_checked_at: now, ...(stats.errors ? { last_error_safe: errors.join(" | ") } : { last_success_at: now, last_error_safe: null }) })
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

}
