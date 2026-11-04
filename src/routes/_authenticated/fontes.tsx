import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { fmtDate, useIsAdmin } from "@/lib/data";
import { syncCoinGecko, testCoinGecko } from "@/lib/coingecko.functions";

export const Route = createFileRoute("/_authenticated/fontes")({
  head: () => ({ meta: [{ title: "Fontes de Dados — Crypto Radar" }] }),
  component: Fontes,
});

const INFO: Record<string, { name: string; note?: string }> = {
  coingecko: { name: "CoinGecko" },
  coinmarketcap: { name: "CoinMarketCap", note: "Requer COINMARKETCAP_API_KEY. Integração prevista para a próxima etapa." },
  defillama: { name: "DefiLlama", note: "API pública. Integração prevista para a próxima etapa." },
  github: { name: "GitHub", note: "Token opcional. Integração prevista para a próxima etapa." },
};
const STATUS_CLS: Record<string, string> = {
  connected: "text-success", degraded: "text-warning", error: "text-destructive", configured: "text-primary", not_configured: "text-muted-foreground",
};

function Fontes() {
  const qc = useQueryClient();
  const me = useIsAdmin();
  const isAdmin = me.data?.role === "admin";
  const test = useServerFn(testCoinGecko);
  const sync = useServerFn(syncCoinGecko);
  const [busy, setBusy] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["sources"],
    queryFn: async () => {
      const { data: sources } = await supabase.from("data_sources").select("*").order("provider");
      const { data: runs } = await supabase.from("collection_runs").select("*").order("started_at", { ascending: false }).limit(15);
      const { count: obs } = await supabase.from("market_observations").select("*", { count: "exact", head: true }).eq("source_provider", "coingecko");
      return { sources: sources ?? [], runs: runs ?? [], obs: obs ?? 0 };
    },
  });

  async function run(kind: "test" | "sync") {
    setBusy(kind);
    try {
      if (kind === "test") {
        const r = await test();
        r.ok ? toast.success(`CoinGecko respondeu${r.hasKey ? "" : " (sem chave — limite público)"}.`) : toast.error(r.error ?? "Falha");
      } else {
        const r = await sync({ data: { limit: 100 } });
        r.status === "error"
          ? toast.error(r.error ?? "Falha na coleta")
          : toast.success(`Coleta ${r.status}: ${r.inserted} novos, ${r.updated} atualizados, ${r.skipped} ignorados.`);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
      qc.invalidateQueries();
    }
  }

  return (
    <>
      <PageHeader title="Fontes de Dados" subtitle="Coleta manual sob demanda. Nenhuma tarefa automática está ativa." />
      <div className="grid gap-3 md:grid-cols-2">
        {q.data?.sources.map((s) => {
          const info = INFO[s.provider];
          const isCg = s.provider === "coingecko";
          return (
            <div key={s.id} className="rounded-lg border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold">{info?.name}</div>
                  <div className="font-mono text-xs text-muted-foreground">{s.data_domain}</div>
                </div>
                <span className={`font-mono text-xs ${STATUS_CLS[s.connection_status]}`}>{s.connection_status}</span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-1 text-xs">
                <dt className="text-muted-foreground">Última tentativa</dt><dd>{fmtDate(s.last_checked_at)}</dd>
                <dt className="text-muted-foreground">Último sucesso</dt><dd>{fmtDate(s.last_success_at)}</dd>
                {isCg && s.data_domain === "market" && (<><dt className="text-muted-foreground">Observações</dt><dd>{q.data.obs}</dd></>)}
              </dl>
              {s.last_error_safe && <p className="mt-2 text-xs text-destructive">{s.last_error_safe}</p>}
              {info?.note && <p className="mt-2 text-xs text-muted-foreground">{info.note}</p>}
              {isCg && s.data_domain === "market" && (
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="outline" disabled={!isAdmin || !!busy} onClick={() => run("test")}>
                    {busy === "test" ? "Testando…" : "Testar conexão"}
                  </Button>
                  <Button size="sm" disabled={!isAdmin || !!busy} onClick={() => run("sync")}>
                    {busy === "sync" ? "Coletando…" : "Sincronizar top 100"}
                  </Button>
                </div>
              )}
              {isCg && !isAdmin && s.data_domain === "market" && <p className="mt-2 text-xs text-muted-foreground">Somente administradores podem coletar.</p>}
            </div>
          );
        })}
      </div>
      <h2 className="mb-3 mt-8 text-lg font-semibold">Registros de coleta</h2>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="font-mono uppercase text-muted-foreground">
            <tr>{["Fonte", "Domínio", "Status", "Início", "Encontrados", "Novos", "Atualizados", "Ignorados", "Erros"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr>
          </thead>
          <tbody>
            {q.data?.runs.map((r) => (
              <tr key={r.id} className="border-t">
                <td className="px-3 py-2">{r.source_provider}</td><td className="px-3 py-2">{r.data_domain}</td>
                <td className={`px-3 py-2 font-mono ${r.execution_status === "success" ? "text-success" : r.execution_status === "error" ? "text-destructive" : "text-warning"}`} title={r.error_summary_safe ?? ""}>{r.execution_status}</td>
                <td className="px-3 py-2">{fmtDate(r.started_at)}</td><td className="px-3 py-2">{r.records_found}</td>
                <td className="px-3 py-2">{r.records_inserted}</td><td className="px-3 py-2">{r.records_updated}</td>
                <td className="px-3 py-2">{r.records_skipped}</td><td className="px-3 py-2">{r.error_count}</td>
              </tr>
            ))}
            {q.data?.runs.length === 0 && <tr><td colSpan={9} className="px-3 py-6 text-center text-muted-foreground">Nenhuma coleta ainda.</td></tr>}
          </tbody>
        </table>
      </div>
    </>
  );
}
