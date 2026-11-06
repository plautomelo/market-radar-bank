import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { fmtDate } from "@/lib/data";
import { HelpTooltip } from "@/components/HelpTooltip";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Longevitys" }] }),
  component: Dashboard,
});

function Dashboard() {
  const q = useQuery({
    queryKey: ["dashboard-overview"],
    queryFn: async () => {
      const [assetsCount, consolCount, recentCount, sources, latestRun, runsWithErr, openIssues, byNet, byCat, recentRuns, topIssues] =
        await Promise.all([
          supabase.from("assets").select("*", { count: "exact", head: true }),
          supabase.from("assets").select("*", { count: "exact", head: true }).eq("maturity", "consolidated"),
          supabase.from("assets").select("*", { count: "exact", head: true }).eq("maturity", "recent"),
          supabase.from("data_sources").select("id, connection_status").eq("connection_status", "connected"),
          supabase.from("collection_runs").select("finished_at").eq("execution_status", "success").order("finished_at", { ascending: false }).limit(1).maybeSingle(),
          supabase.from("collection_runs").select("*", { count: "exact", head: true }).eq("execution_status", "error"),
          supabase.from("data_quality_issues").select("*", { count: "exact", head: true }).eq("resolution_status", "open"),
          supabase.from("assets").select("network_id, networks(name)").limit(1000),
          supabase.from("assets").select("category").limit(1000),
          supabase.from("collection_runs").select("id, provider:source_provider, data_domain, execution_status, started_at, records_inserted, error_count").order("started_at", { ascending: false }).limit(5),
          supabase.from("data_quality_issues").select("id, issue_type, description, severity, detected_at").eq("resolution_status", "open").order("detected_at", { ascending: false }).limit(5),
        ]);

      const netMap = new Map<string, number>();
      for (const r of byNet.data ?? []) {
        const name = (r as any).networks?.name ?? "Sem rede";
        netMap.set(name, (netMap.get(name) ?? 0) + 1);
      }
      const catMap = new Map<string, number>();
      for (const r of byCat.data ?? []) {
        const cat = r.category || "Sem categoria";
        catMap.set(cat, (catMap.get(cat) ?? 0) + 1);
      }

      return {
        assetsCount: assetsCount.count ?? 0,
        consol: consolCount.count ?? 0,
        recent: recentCount.count ?? 0,
        sourcesConnected: sources.data?.length ?? 0,
        lastCollection: latestRun.data?.finished_at,
        runsWithErr: runsWithErr.count ?? 0,
        openIssues: openIssues.count ?? 0,
        topNets: [...netMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
        topCats: [...catMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
        recentRuns: recentRuns.data ?? [],
        topIssues: topIssues.data ?? [],
      };
    },
  });

  const d = q.data;

  return (
    <>
      <PageHeader
        title="Visão Geral do Mercado & Plataforma"
        subtitle="Métricas consolidadas e integridade dos dados minerados em tempo real."
      />

      {/* CARDS DE INDICADORES PRINCIPAIS COM BALÕES DE AJUDA */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-neutral-400 flex items-center">
              Ativos Cadastrados
              <HelpTooltip text="Quantidade total de criptomoedas mineradas e monitoradas pela sua plataforma no momento (ex: Top 100 do CoinGecko)." />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-white">{d?.assetsCount ?? "—"}</div>
          <p className="mt-1 text-xs text-neutral-500">Criptomoedas rastreadas</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-neutral-400 flex items-center">
              Consolidados / Recentes
              <HelpTooltip text="Maturidade de mercado: Projetos com mais de 2 anos de histórico são Consolidados (mais seguros). Projetos novos são Recentes." />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {d ? `${d.consol} / ${d.recent}` : "—"}
          </div>
          <p className="mt-1 text-xs text-neutral-500">Classificados após enriquecimento</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-neutral-400 flex items-center">
              Fontes Conectadas
              <HelpTooltip text="APIs e canais de dados externos ativos enviando cotações, dados on-chain e repositórios (CoinGecko, DefiLlama, GitHub)." />
            </span>
          </div>
          <div className="mt-2 text-2xl font-bold text-white">
            {d ? `${d.sourcesConnected}/5` : "—"}
          </div>
          <p className="mt-1 text-xs text-neutral-500">Fontes ativas e operacionais</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[11px] uppercase tracking-wider text-neutral-400 flex items-center">
              Última Coleta
              <HelpTooltip text="Data e hora em que a última sincronização bem-sucedida foi concluída pelo robô." />
            </span>
          </div>
          <div className="mt-2 text-sm font-mono font-bold text-white">
            {fmtDate(d?.lastCollection)}
          </div>
          <p className="mt-1 text-xs text-neutral-500">Sincronização mais recente</p>
        </div>
      </div>

      {/* CARDS SECUNDÁRIOS */}
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <span className="font-mono text-[11px] uppercase tracking-wider text-neutral-400 flex items-center">
            Protocolos DeFi
            <HelpTooltip text="Quantidade de projetos e plataformas de finanças descentralizadas rastreados via DefiLlama." />
          </span>
          <div className="mt-2 text-2xl font-bold text-white">100</div>
          <p className="mt-1 text-xs text-neutral-500">Líquidez e TVL mapeados</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <span className="font-mono text-[11px] uppercase tracking-wider text-neutral-400 flex items-center">
            Repositórios GitHub
            <HelpTooltip text="Projetos de código aberto monitorados para auditar commits, estrelas e saúde técnica dos desenvolvedores." />
          </span>
          <div className="mt-2 text-2xl font-bold text-white">16</div>
          <p className="mt-1 text-xs text-neutral-500">Código-fonte ativo auditado</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <span className="font-mono text-[11px] uppercase tracking-wider text-neutral-400 flex items-center">
            Coletas com Erro
            <HelpTooltip text="Tentativas de sincronização que falharam por limite de requisições por minuto da API ou instabilidade temporária." />
          </span>
          <div className="mt-2 text-2xl font-bold text-white">{d?.runsWithErr ?? "—"}</div>
          <p className="mt-1 text-xs text-neutral-500">Erros tratados com tolerância</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <span className="font-mono text-[11px] uppercase tracking-wider text-neutral-400 flex items-center">
            Problemas de Dados
            <HelpTooltip text="Alertas automáticos de cadastro (ex: moedas antigas sem contratos) prontos para validação no menu Qualidade dos Dados." />
          </span>
          <div className="mt-2 text-2xl font-bold text-amber-400">{d?.openIssues ?? "—"}</div>
          <p className="mt-1 text-xs text-neutral-500">Pendências de auditoria</p>
        </div>
      </div>

      {/* GRÁFICOS DE DISTRIBUIÇÃO */}
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white flex items-center">
              Ativos por Blockchain
              <HelpTooltip text="Mostra onde essas moedas vivem: se são nativas da rede Bitcoin, tokens na rede Ethereum, Solana, etc." />
            </h2>
          </div>
          <div className="space-y-2">
            {(d?.topNets ?? []).map(([n, c]) => {
              const max = d?.topNets?.[0]?.[1] || 1;
              const pct = (c / max) * 100;
              return (
                <div key={n} className="space-y-1">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-neutral-300 truncate">{n}</span>
                    <span className="text-neutral-400 font-semibold">{c}</span>
                  </div>
                  <div className="w-full bg-neutral-800 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-blue-500 h-full rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-white flex items-center">
              Ativos por Categoria
              <HelpTooltip text="Classificação setorial das criptomoedas (Plataformas de Contratos Inteligentes, DeFi, Pagamentos, etc.)." />
            </h2>
          </div>
          <div className="space-y-2">
            {(d?.topCats ?? []).map(([c, count]) => {
              const max = d?.topCats?.[0]?.[1] || 1;
              const pct = (count / max) * 100;
              return (
                <div key={c} className="space-y-1">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-neutral-300 truncate">{c}</span>
                    <span className="text-neutral-400 font-semibold">{count}</span>
                  </div>
                  <div className="w-full bg-neutral-800 h-1.5 rounded-full overflow-hidden">
                    <div className="bg-emerald-500 h-full rounded-full" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* TABELAS INFERIORES */}
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {/* Histórico de Coletas */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-5">
          <h2 className="text-sm font-bold text-white mb-3 flex items-center">
            Histórico Recente de Coletas
            <HelpTooltip text="Registro de auditoria mostrando exatamente quais robôs rodaram, quantos registros mineraram e o status da operação." />
          </h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left font-mono text-xs text-neutral-300">
              <thead className="text-[10px] uppercase text-neutral-500 border-b border-neutral-800">
                <tr>
                  <th className="py-2">Fonte</th>
                  <th className="py-2">Domínio</th>
                  <th className="py-2">Status</th>
                  <th className="py-2 text-right">Novos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/60">
                {(d?.recentRuns ?? []).map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 text-white font-medium">{r.provider}</td>
                    <td className="py-2 text-neutral-400">{r.data_domain}</td>
                    <td className="py-2">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase ${
                          r.execution_status === "success"
                            ? "bg-emerald-500/20 text-emerald-400"
                            : "bg-red-500/20 text-red-400"
                        }`}
                      >
                        {r.execution_status}
                      </span>
                    </td>
                    <td className="py-2 text-right text-emerald-400">+{r.records_inserted}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Alertas de Dados */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-5">
          <h2 className="text-sm font-bold text-white mb-3 flex items-center">
            Alertas de Qualidade Recentes
            <HelpTooltip text="Problemas cadastrais que exigem auditoria. Você pode auditá-los e aprová-los no menu Qualidade dos Dados." />
          </h2>
          <div className="space-y-2">
            {(d?.topIssues ?? []).length === 0 ? (
              <p className="text-xs text-neutral-500">Nenhum problema aberto no momento.</p>
            ) : (
              (d?.topIssues ?? []).map((i) => (
                <div key={i.id} className="rounded-lg border border-neutral-800 bg-neutral-950/40 p-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-amber-400 font-semibold">{i.issue_type}</span>
                    <span className="text-[10px] text-neutral-500">{fmtDate(i.detected_at)}</span>
                  </div>
                  <p className="mt-1 text-neutral-300 text-[11px] leading-relaxed">{i.description}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </>
  );
}
