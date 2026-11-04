import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { toast } from "sonner";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, Stat } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { MATURITY_LABEL, fmtDate, fmtPct, fmtUsd, useIsAdmin } from "@/lib/data";
import { enrichAsset } from "@/lib/coingecko.functions";

export const Route = createFileRoute("/_authenticated/ativos/$assetId")({
  head: () => ({ meta: [{ title: "Detalhes do ativo — Crypto Radar" }] }),
  component: AssetDetail,
});

function AssetDetail() {
  const { assetId } = Route.useParams();
  const qc = useQueryClient();
  const me = useIsAdmin();
  const enrich = useServerFn(enrichAsset);
  const [busy, setBusy] = useState(false);

  const q = useQuery({
    queryKey: ["asset", assetId],
    queryFn: async () => {
      const { data: a } = await supabase.from("assets").select("*, networks(name, slug, network_family)").eq("id", assetId).maybeSingle();
      const { data: maps } = await supabase.from("asset_provider_mappings").select("*").eq("asset_id", assetId);
      const { data: obs } = await supabase.from("market_observations").select("*").eq("asset_id", assetId).order("observed_at", { ascending: false }).limit(200);
      const { data: prof } = await supabase.from("project_profiles").select("*").eq("asset_id", assetId);
      return { a, maps: maps ?? [], obs: obs ?? [], prof: prof ?? [] };
    },
  });

  if (!q.data) return <div className="text-sm text-muted-foreground">Carregando…</div>;
  const { a, maps, obs, prof } = q.data;
  if (!a) return <div>Ativo não encontrado. <Link to="/ativos" className="text-primary">Voltar</Link></div>;
  const last = obs[0];
  const series = [...obs].reverse().map((o) => ({ t: new Date(o.observed_at).toLocaleDateString("pt-BR"), p: o.price_usd }));
  const p = prof[0];
  const social = (p?.social_links ?? {}) as Record<string, string>;

  async function doEnrich() {
    setBusy(true);
    try {
      await enrich({ data: { assetId } });
      toast.success("Dados fundamentais atualizados.");
      qc.invalidateQueries();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link to="/ativos" className="text-xs text-muted-foreground hover:text-foreground">← Radar de Ativos</Link>
      <PageHeader title={`${a.name} · ${a.symbol}`} subtitle={`${(a as any).networks?.name} · ${a.asset_kind} · ${MATURITY_LABEL[a.maturity]}`}>
        {me.data?.role === "admin" && (
          <Button size="sm" variant="outline" disabled={busy} onClick={doEnrich}>{busy ? "Buscando…" : "Buscar dados fundamentais"}</Button>
        )}
      </PageHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Preço (USD)" value={fmtUsd(last?.price_usd)} hint={last ? `${last.source_provider} · ${fmtDate(last.observed_at)}` : "Sem observações"} />
        <Stat label="Cap. de mercado" value={fmtUsd(last?.market_cap, true)} />
        <Stat label="Volume 24h" value={fmtUsd(last?.volume_24h, true)} />
        <Stat label="24h / 7d / 30d" value={<span className="font-mono text-sm">{fmtPct(last?.price_change_24h)} · {fmtPct(last?.price_change_7d)} · {fmtPct(last?.price_change_30d)}</span>} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="rounded-lg border bg-card p-4 lg:col-span-2">
          <h3 className="mb-3 text-sm font-semibold">Histórico de preço coletado ({obs.length} observações)</h3>
          {series.length < 2 ? <p className="text-sm text-muted-foreground">É preciso ao menos duas coletas para exibir o histórico.</p> : (
            <div className="h-64"><ResponsiveContainer><LineChart data={series}>
              <XAxis dataKey="t" stroke="var(--muted-foreground)" fontSize={11} />
              <YAxis stroke="var(--muted-foreground)" fontSize={11} domain={["auto", "auto"]} />
              <Tooltip contentStyle={{ background: "var(--popover)", border: "1px solid var(--border)" }} />
              <Line dataKey="p" stroke="var(--chart-1)" dot={false} strokeWidth={2} />
            </LineChart></ResponsiveContainer></div>
          )}
        </div>
        <div className="space-y-3 rounded-lg border bg-card p-4 text-xs">
          <h3 className="text-sm font-semibold">Identidade</h3>
          <div><div className="text-muted-foreground">Chave canônica</div><div className="break-all font-mono">{a.canonical_key}</div></div>
          {a.contract_address && <div><div className="text-muted-foreground">Contrato</div><div className="break-all font-mono">{a.contract_address}</div></div>}
          <div><div className="text-muted-foreground">Oferta circulante / total / máx.</div><div className="font-mono">{last?.circulating_supply ?? "—"} / {last?.total_supply ?? "—"} / {last?.max_supply ?? "—"}</div></div>
          <div>
            <div className="text-muted-foreground">Identificações externas</div>
            {maps.map((m) => <div key={m.id} className="font-mono">{m.provider}: {m.source_url ? <a href={m.source_url} target="_blank" rel="noreferrer" className="text-primary">{m.provider_asset_id}</a> : m.provider_asset_id}</div>)}
          </div>
        </div>
      </div>
      <div className="mt-4 rounded-lg border bg-card p-4 text-sm">
        <h3 className="mb-2 font-semibold">Dados fundamentais</h3>
        {!p ? <p className="text-muted-foreground">Ainda não coletados.</p> : (
          <>
            <p className="whitespace-pre-line text-muted-foreground">{p.description ?? "Sem descrição na fonte."}</p>
            <div className="mt-3 flex flex-wrap gap-3 text-xs">
              {a.category && <span>Categoria: {a.category}</span>}
              {a.launch_date && <span>Lançamento: {new Date(a.launch_date).toLocaleDateString("pt-BR")}</span>}
              {p.website && <a className="text-primary" href={p.website} target="_blank" rel="noreferrer">Site</a>}
              {p.whitepaper_url && <a className="text-primary" href={p.whitepaper_url} target="_blank" rel="noreferrer">Whitepaper</a>}
              {Object.entries(social).map(([k, v]) => <a key={k} className="text-primary" href={v} target="_blank" rel="noreferrer">{k}</a>)}
              <span className="text-muted-foreground">Fonte: {p.source_provider} · {fmtDate(p.collected_at)}</span>
            </div>
          </>
        )}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Conteúdo educacional. Não constitui recomendação de investimento.</p>
    </>
  );
}
