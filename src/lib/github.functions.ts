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
    const { runCollection } = await import("./collection-runner.server");
    return runCollection("github", data.limit);
  });