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
    await assertAdmin(context as Ctx);
    const { runCollection } = await import("./collection-runner.server");
    return runCollection("coingecko", data.limit);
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