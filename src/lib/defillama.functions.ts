import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type Ctx = { supabase: any; userId: string };

async function assertAdmin(ctx: Ctx) {
  const { data, error } = await ctx.supabase.rpc("has_role", { _user_id: ctx.userId, _role: "admin" });
  if (error || !data) throw new Error("Apenas administradores podem executar coletas.");
}

async function dlFetch(path: string): Promise<any> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 25000);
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

async function sha256(obj: unknown) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(obj)));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const testDefiLlama = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const now = new Date().toISOString();
    try {
      const list = await dlFetch("/protocols");
      const ok = Array.isArray(list) && list.length > 0;
      await supabaseAdmin
        .from("data_sources")
        .update({
          connection_status: ok ? "connected" : "degraded",
          last_checked_at: now,
          ...(ok ? { last_success_at: now, last_error_safe: null } : { last_error_safe: "Resposta inesperada" }),
        })
        .eq("provider", "defillama");
      return { ok, count: list.length };
    } catch (e) {
      await supabaseAdmin
        .from("data_sources")
        .update({ connection_status: "error", last_checked_at: now, last_error_safe: (e as Error).message })
        .eq("provider", "defillama");
      return { ok: false, error: (e as Error).message };
    }
  });

export const syncDefiLlama = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { limit?: number }) => ({ limit: Math.min(Math.max(Number(d?.limit) || 100, 10), 200) }))
  .handler(async ({ context, data }) => {
    await assertAdmin(context as Ctx);
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");

    // --- Lock: impede execução simultânea ---
    const existing = await db
      .from("collection_runs")
      .select("id")
      .eq("source_provider", "defillama")
      .eq("execution_status", "running")
      .order("started_at", { ascending: false })
      .limit(1);
    if (existing?.data?.length) {
      return { status: "skipped", reason: "already_running" };
    }

    const { data: run } = await db
      .from("collection_runs")
      .insert({ source_provider: "defillama", data_domain: "defi", execution_status: "running" })
      .select("id")
      .maybeSingle();
    const runId = run?.id ?? null;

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

      for (const p of sorted) {
        try {
          const providerId = String(p.id);
          const slug = String(p.slug || p.name).toLowerCase().replace(/[^a-z0-9-]+/g, "-");
          const chain = p.chain || (Array.isArray(p.chains) ? p.chains[0] : null) || "Multi-Chain";

          const protoRow = {
            name: String(p.name),
            slug,
            category: p.category ? String(p.category) : "DeFi",
            blockchain: chain,
            website: p.url ? String(p.url) : null,
            description: p.description ? String(p.description).slice(0, 3000) : null,
            provider_protocol_id: providerId,
            source_provider: "defillama",
          };

          const isExisting = protocolMap.has(providerId);

          const { data: upProto, error: upErr } = await db
            .from("protocols")
            .upsert(protoRow, { onConflict: "source_provider,provider_protocol_id" })
            .select("id")
            .single();

          if (upErr || !upProto) throw new Error(upErr?.message || "falha ao salvar protocolo");

          const protocolId = upProto.id;
          protocolMap.set(providerId, protocolId);
          isExisting ? stats.updated++ : stats.inserted++;

          const snap = {
            protocol_id: protocolId,
            source_provider: "defillama",
            tvl_usd: p.tvl != null && p.tvl >= 0 ? p.tvl : null,
            fees_usd: null,
            revenue_usd: null,
            observed_at: now,
            payload_hash: await sha256({ id: p.id, tvl: p.tvl }),
          };

          await db
            .from("protocol_snapshots")
            .upsert(snap, { onConflict: "protocol_id,source_provider,observed_at", ignoreDuplicates: true });

          const geckoId = p.gecko_id ? String(p.gecko_id).toLowerCase() : null;
          if (geckoId && assetByGeckoId.has(geckoId)) {
            const assetId = assetByGeckoId.get(geckoId);
            const { error: linkErr } = await db.from("protocol_asset_links").upsert(
              {
                protocol_id: protocolId,
                asset_id: assetId,
                relationship_type: "governance_token",
                source_provider: "defillama",
              },
              { onConflict: "protocol_id,asset_id,relationship_type", ignoreDuplicates: true }
            );
            if (!linkErr) stats.linked++;
          }
        } catch (itemErr) {
          stats.errors++;
          if (errors.length < 5) errors.push(`${p?.name}: ${(itemErr as Error).message}`);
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
  });
