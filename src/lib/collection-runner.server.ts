import type { CollectionProvider } from "./collection-policy";

// Imported only after admin authorization or managed cron authentication.
export async function runCollection(provider: CollectionProvider, limit: number) {
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const domain = provider === "coingecko" ? "market" : provider === "defillama" ? "defi" : "development";
  const { data: runId, error } = await db.rpc("begin_collection", { p_provider: provider, p_domain: domain });
  if (error) throw new Error(`Falha na trava de coleta: ${error.message}`);
  if (!runId) return { status: "skipped", found: 0, inserted: 0, updated: 0, skipped: 0, linked: 0, errors: 0, error: "Já existe uma coleta em andamento." };
  try {
    const collectors = await import("./collectors.functions");
    const result = provider === "coingecko"
      ? await collectors.collectCoinGecko(db, runId, { limit })
      : provider === "defillama"
        ? await collectors.collectDefiLlama(db, runId, { limit })
        : await collectors.collectGitHub(db, runId, { limit });
    return { linked: 0, error: undefined as string | undefined, ...result };
  } catch (e) {
    const message = e instanceof Error ? e.message : "Falha inesperada na coleta";
    await db.from("collection_runs").update({ execution_status: "error", finished_at: new Date().toISOString(), error_count: 1, error_summary_safe: message }).eq("id", runId);
    throw e;
  } finally {
    const { error: releaseError } = await db.rpc("end_collection", { p_provider: provider, p_run: runId });
    if (releaseError) console.error("Falha ao liberar trava de coleta", releaseError.message);
  }
}