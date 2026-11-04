import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, Stat } from "@/components/AppShell";
import { fmtDate } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard — Crypto Radar" }] }),
  component: Dashboard,
});

const count = async (table: any, f?: (q: any) => any) => {
  let q = supabase.from(table).select("*", { count: "exact", head: true });
  if (f) q = f(q);
  const { count } = await q;
  return count ?? 0;
};

function Dashboard() {
  const q = useQuery({
    queryKey: ["dashboard"],
    queryFn: async () => {
      const [assets, consolidated, recent, protocols, repos, connected, runErrors, openIssues] = await Promise.all([
        count("assets"),
        count("assets", (q) => q.eq("maturity", "consolidated")),
        count("assets", (q) => q.eq("maturity", "recent")),
        count("protocols"),
        count("development_repositories"),
        count("data_sources", (q) => q.eq("connection_status", "connected")),
        count("collection_runs", (q) => q.eq("execution_status", "error")),
        count("data_quality_issues", (q) => q.eq("resolution_status", "open")),
      ]);
      const { data: rows } = await supabase.from("assets").select("category, networks(name)").limit(1000);
      const byNet = new Map<string, number>();
      const byCat = new Map<string, number>();
      for (const r of rows ?? []) {
        const n = (r as any).networks?.name ?? "—";
        byNet.set(n, (byNet.get(n) ?? 0) + 1);
        const c = r.category ?? "Sem categoria";
        byCat.set(c, (byCat.get(c) ?? 0) + 1);
      }
      const top = (m: Map<string, number>) =>
        [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, value]) => ({ name, value }));
      const { data: runs } = await supabase.from("collection_runs").select("*").order("started_at", { ascending: false }).limit(6);
      const { data: issues } = await supabase
        .from("data_quality_issues")
        .select("*")
        .eq("resolution_status", "open")
        .order("detected_at", { ascending: false })
        .limit(5);
      return { assets, consolidated, recent, protocols, repos, connected, runErrors, openIssues, byNet: top(byNet), byCat: top(byCat), runs: runs ?? [], issues: issues ?? [] };
    },
  });
  const d = q.data;

  return (
    <>
      <PageHeader title="Visão geral" subtitle="Indicadores calculados diretamente do banco de dados." />
      {!d ? (
        <div className="text-sm text-muted-foreground">Carregando…</div>
      ) : (
        <div className="space-y-6">
          {d.assets === 0 && (
            <div className="rounded-lg border border-primary/40 bg-card p-4 text-sm">
              Nenhum ativo cadastrado ainda. Vá em{" "}
              <Link to="/fontes" className="text-primary underline">Fontes de Dados</Link> e execute a primeira coleta da CoinGecko.
            </div>
          )}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Ativos cadastrados" value={d.assets} />
            <Stat label="Consolidados / Recentes" value={`${d.consolidated} / ${d.recent}`} hint="Classificados após enriquecimento" />
            <Stat label="Fontes conectadas" value={`${d.connected} / 5`} />
            <Stat label="Última coleta" value={<span className="text-base">{fmtDate(d.runs[0]?.started_at)}</span>} />
            <Stat label="Protocolos" value={d.protocols} />
            <Stat label="Repositórios" value={d.repos} />
            <Stat label="Coletas com erro" value={d.runErrors} />
            <Stat label="Problemas de dados" value={d.openIssues} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Ativos por blockchain" data={d.byNet} color="var(--chart-1)" />
            <ChartCard title="Ativos por categoria" data={d.byCat} color="var(--chart-2)" />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border bg-card p-4">
              <h3 className="mb-3 text-sm font-semibold">Histórico de coletas</h3>
              {d.runs.length === 0 ? <p className="text-sm text-muted-foreground">Nenhuma coleta registrada.</p> : (
                <ul className="space-y-2 text-sm">
                  {d.runs.map((r) => (
                    <li key={r.id} className="flex justify-between gap-2 font-mono text-xs">
                      <span>{r.source_provider} · {r.data_domain}</span>
                      <span className={r.execution_status === "success" ? "text-success" : r.execution_status === "error" ? "text-destructive" : "text-warning"}>
                        {r.execution_status} · +{r.records_inserted}
                      </span>
                      <span className="text-muted-foreground">{fmtDate(r.started_at)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-lg border bg-card p-4">
              <h3 className="mb-3 text-sm font-semibold">Alertas de dados</h3>
              {d.issues.length === 0 ? <p className="text-sm text-muted-foreground">Nenhum problema em aberto.</p> : (
                <ul className="space-y-2 text-xs">
                  {d.issues.map((i) => (
                    <li key={i.id}><span className="font-mono text-warning">{i.issue_type}</span> — {i.description}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function ChartCard({ title, data, color }: { title: string; data: { name: string; value: number }[]; color: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <h3 className="mb-3 text-sm font-semibold">{title}</h3>
      {data.length === 0 ? <p className="text-sm text-muted-foreground">Sem dados.</p> : (
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={data} layout="vertical" margin={{ left: 20 }}>
              <XAxis type="number" stroke="var(--muted-foreground)" fontSize={11} allowDecimals={false} />
              <YAxis type="category" dataKey="name" stroke="var(--muted-foreground)" fontSize={11} width={110} />
              <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)" }} cursor={{ fill: "var(--muted)" }} />
              <Bar dataKey="value" fill={color} radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
