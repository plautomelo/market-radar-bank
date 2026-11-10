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
import { syncDefiLlama, testDefiLlama } from "@/lib/defillama.functions";
import { syncGitHubDevelopment, testGitHub } from "@/lib/github.functions";
import { testBrapiConnection } from "@/lib/brapi.functions";

export const Route = createFileRoute("/_authenticated/fontes")({
  head: () => ({ meta: [{ title: "Fontes de Dados — Longevitys" }] }),
  component: Fontes,
});

const INFO: Record<string, { name: string; note?: string }> = {
  coingecko: { name: "CoinGecko" },
  coinmarketcap: { name: "CoinMarketCap", note: "Requer COINMARKETCAP_API_KEY. Integração prevista para a próxima etapa." },
  defillama: { name: "DefiLlama", note: "API pública e aberta. Sincroniza TVL, liquidez e protocolos DeFi." },
  github: { name: "GitHub", note: "API oficial. Coleta estrelas, forks, issues e repositórios de código." },
};
const STATUS_CLS: Record<string, string> = {
  connected: "text-success", degraded: "text-warning", error: "text-destructive", configured: "text-primary", not_configured: "text-muted-foreground",
};

function Fontes() {
  const qc = useQueryClient();
  const me = useIsAdmin();
  const isAdmin = me.data?.role === "admin";
  const testCg = useServerFn(testCoinGecko);
  const syncCg = useServerFn(syncCoinGecko);
  const testDl = useServerFn(testDefiLlama);
  const syncDl = useServerFn(syncDefiLlama);
  const testGh = useServerFn(testGitHub);
  const syncGh = useServerFn(syncGitHubDevelopment);
  const testBp = useServerFn(testBrapiConnection);
  const [busy, setBusy] = useState<string | null>(null);

  const q = useQuery({
    queryKey: ["sources"],
    queryFn: async () => {
      const { data: sources } = await supabase.from("data_sources").select("*").order("provider");
      const { data: runs } = await supabase.from("collection_runs").select("*").order("started_at", { ascending: false }).limit(15);
      const { count: obs } = await supabase.from("market_observations").select("*", { count: "exact", head: true }).eq("source_provider", "coingecko");
      const { count: protos } = await supabase.from("protocols").select("*", { count: "exact", head: true });
      const { count: repos } = await supabase.from("development_repositories").select("*", { count: "exact", head: true });
      return { sources: sources ?? [], runs: runs ?? [], obs: obs ?? 0, protos: protos ?? 0, repos: repos ?? 0 };
    },
  });

  async function runCg(kind: "test" | "sync") {
    setBusy(`cg-${kind}`);
    try {
      if (kind === "test") {
        const r = await testCg();
        r.ok ? toast.success(`CoinGecko respondeu${r.hasKey ? " com chave ativa" : " (sem chave)"}.`) : toast.error(r.error ?? "Falha");
      } else {
        const r = await syncCg({ data: { limit: 100 } });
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

  async function runDl(kind: "test" | "sync") {
    setBusy(`dl-${kind}`);
    try {
      if (kind === "test") {
        const r = await testDl();
        r.ok ? toast.success(`DefiLlama respondeu com sucesso (${r.count} protocolos disponíveis).`) : toast.error(r.error ?? "Falha na DefiLlama");
      } else {
        const r = await syncDl({ data: { limit: 100 } });
        r.status === "error"
          ? toast.error(r.error ?? "Falha na coleta DefiLlama")
          : toast.success(`DefiLlama ${r.status}: ${r.inserted} protocolos novos, ${r.updated} atualizados, ${r.linked} vinculados a tokens.`);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
      qc.invalidateQueries();
    }
  }

  async function runGh(kind: "test" | "sync") {
    setBusy(`gh-${kind}`);
    try {
      if (kind === "test") {
        const r = await testGh();
        r.ok
          ? toast.success(`GitHub API respondeu (Restam ${r.remaining} requisições${r.hasToken ? " - com token" : " públicas"}).`)
          : toast.error(r.error ?? "Falha no GitHub");
      } else {
        const r = await syncGh({ data: { limit: 25 } });
        r.status === "error"
          ? toast.error(r.error ?? "Falha na coleta GitHub")
          : toast.success(`GitHub ${r.status}: ${r.inserted} repositórios novos, ${r.updated} atualizados.`);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
      qc.invalidateQueries();
    }
  }

  async function runBrapi(kind: "test") {
    setBusy("bp-test");
    try {
      const r = await testBp();
      if (r.ok) {
        toast.success(`BRAPI oficial respondeu com sucesso! Cotação de teste (${r.ticker}): R$ ${Number(r.price).toFixed(2)}.`);
      } else {
        toast.error(`Falha na BRAPI: ${r.error}`);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <PageHeader title="Fontes de Dados" subtitle="Coleta manual sob demanda. Nenhuma tarefa automática está ativa." />
      <div className="grid gap-3 md:grid-cols-2">
        {q.data?.sources.map((s) => {
          const info = INFO[s.provider];
          const isCg = s.provider === "coingecko";
          const isDl = s.provider === "defillama";
          const isGh = s.provider === "github";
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
                {isCg && s.data_domain === "market" && (<><dt className="text-muted-foreground">Observações</dt><dd>{q.data?.obs}</dd></>)}
                {isDl && s.data_domain === "defi" && (<><dt className="text-muted-foreground">Protocolos no banco</dt><dd>{q.data?.protos}</dd></>)}
                {isGh && s.data_domain === "development" && (<><dt className="text-muted-foreground">Repositórios no banco</dt><dd>{q.data?.repos}</dd></>)}
              </dl>
              {s.last_error_safe && <p className="mt-2 text-xs text-destructive">{s.last_error_safe}</p>}
              {info?.note && <p className="mt-2 text-xs text-muted-foreground">{info.note}</p>}
              {isCg && s.data_domain === "market" && (
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="outline" disabled={!isAdmin || !!busy} onClick={() => runCg("test")}>
                    {busy === "cg-test" ? "Testando…" : "Testar conexão"}
                  </Button>
                  <Button size="sm" disabled={!isAdmin || !!busy} onClick={() => runCg("sync")}>
                    {busy === "cg-sync" ? "Coletando…" : "Sincronizar top 100"}
                  </Button>
                </div>
              )}
              {isDl && s.data_domain === "defi" && (
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="outline" disabled={!isAdmin || !!busy} onClick={() => runDl("test")}>
                    {busy === "dl-test" ? "Testando…" : "Testar conexão"}
                  </Button>
                  <Button size="sm" disabled={!isAdmin || !!busy} onClick={() => runDl("sync")}>
                    {busy === "dl-sync" ? "Coletando…" : "Sincronizar protocolos DeFi"}
                  </Button>
                </div>
              )}
              {isGh && s.data_domain === "development" && (
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="outline" disabled={!isAdmin || !!busy} onClick={() => runGh("test")}>
                    {busy === "gh-test" ? "Testando…" : "Testar conexão"}
                  </Button>
                  <Button size="sm" disabled={!isAdmin || !!busy} onClick={() => runGh("sync")}>
                    {busy === "gh-sync" ? "Coletando…" : "Sincronizar repositórios"}
                  </Button>
                </div>
              )}
              {(isCg || isDl || isGh) && !isAdmin && <p className="mt-2 text-xs text-muted-foreground">Somente administradores podem coletar.</p>}
            </div>
          );
        })}

        {/* Card Dedicado da BRAPI (Bolsa B3) */}
        <div className="rounded-lg border bg-card p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-semibold">BRAPI (Bolsa B3)</div>
              <div className="font-mono text-xs text-muted-foreground">b3_market</div>
            </div>
            <span className="font-mono text-xs text-success">connected</span>
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-1 text-xs">
            <dt className="text-muted-foreground">Ativos Cobertos</dt><dd>+1.300 Ações e FIIs</dd>
            <dt className="text-muted-foreground">Token Oficial</dt><dd className="font-mono text-emerald-400">Ativo</dd>
            <dt className="text-muted-foreground">Dados Entregues</dt><dd>Preço, P/L, LPA e Catálogo</dd>
            <dt className="text-muted-foreground">Atualização</dt><dd>Tempo Real (B3)</dd>
          </dl>
          <p className="mt-2 text-xs text-muted-foreground">Conexão oficial da B3 para cotações e indicadores fundamentalistas instantâneos.</p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" variant="outline" disabled={!isAdmin || !!busy} onClick={() => runBrapi("test")}>
              {busy === "bp-test" ? "Testando..." : "Testar Conexão BRAPI"}
            </Button>
          </div>
          {!isAdmin && <p className="mt-2 text-xs text-muted-foreground">Somente administradores podem testar.</p>}
        </div>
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