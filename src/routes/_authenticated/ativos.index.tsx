import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { MATURITY_LABEL, fmtPct, fmtUsd } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/ativos/")({
  head: () => ({ meta: [{ title: "Radar de Ativos — Crypto Radar" }] }),
  component: Radar,
});

const PAGE = 25;
const sel = "rounded-md border bg-input/30 px-2 py-2 text-sm";

function Radar() {
  const [search, setSearch] = useState("");
  const [network, setNetwork] = useState("");
  const [category, setCategory] = useState("");
  const [kind, setKind] = useState("");
  const [maturity, setMaturity] = useState("");
  const [source, setSource] = useState("");
  const [page, setPage] = useState(0);

  const opts = useQuery({
    queryKey: ["radar-opts"],
    queryFn: async () => {
      const { data: a } = await supabase.from("assets").select("network_id, category, networks(name)").limit(1000);
      const nets = new Map<string, string>();
      const cats = new Set<string>();
      for (const r of a ?? []) {
        nets.set(r.network_id, (r as any).networks?.name ?? r.network_id);
        if (r.category) cats.add(r.category);
      }
      return { nets: [...nets.entries()].sort((x, y) => x[1].localeCompare(y[1])), cats: [...cats].sort() };
    },
  });

  const q = useQuery({
    queryKey: ["radar", search, network, category, kind, maturity, source, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const s = search.trim().replace(/[,()%]/g, "");
      let query = supabase
        .from("assets")
        .select(`id, name, symbol, canonical_key, asset_kind, category, maturity, networks(name)${source ? ", asset_provider_mappings!inner(provider)" : ""}`, { count: "exact" })
        .order("name")
        .range(page * PAGE, page * PAGE + PAGE - 1);
      if (s) {
        const isUuid = /^[0-9a-f-]{36}$/i.test(s);
        query = isUuid ? query.eq("id", s) : query.or(`name.ilike.%${s}%,symbol.ilike.%${s}%,canonical_key.ilike.%${s}%`);
      }
      if (network) query = query.eq("network_id", network);
      if (category) query = query.eq("category", category);
      if (kind) query = query.eq("asset_kind", kind);
      if (maturity) query = query.eq("maturity", maturity);
      if (source) query = query.eq("asset_provider_mappings.provider", source);
      const { data, count, error } = await query;
      if (error) throw error;
      const rows = (data ?? []) as any[];
      const ids = rows.map((r) => r.id);
      const latest = new Map<string, any>();
      if (ids.length) {
        const { data: obs } = await supabase
          .from("market_observations")
          .select("asset_id, price_usd, market_cap, price_change_24h, observed_at")
          .in("asset_id", ids)
          .order("observed_at", { ascending: false })
          .limit(ids.length * 10);
        for (const o of obs ?? []) if (!latest.has(o.asset_id)) latest.set(o.asset_id, o);
      }
      return { rows: rows.map((r) => ({ ...r, m: latest.get(r.id) })), count: count ?? 0 };
    },
  });

  const reset = (fn: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => {
    fn(e.target.value);
    setPage(0);
  };
  const pages = Math.max(1, Math.ceil((q.data?.count ?? 0) / PAGE));

  return (
    <>
      <PageHeader title="Radar de Ativos" subtitle={`${q.data?.count ?? 0} ativos encontrados`} />
      <div className="mb-4 grid gap-2 md:grid-cols-6">
        <Input className="md:col-span-2" placeholder="Nome, símbolo ou identificador…" value={search} onChange={reset(setSearch)} />
        <select className={sel} value={network} onChange={reset(setNetwork)}>
          <option value="">Todas as redes</option>
          {opts.data?.nets.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </select>
        <select className={sel} value={category} onChange={reset(setCategory)}>
          <option value="">Todas as categorias</option>
          {opts.data?.cats.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select className={sel} value={kind} onChange={reset(setKind)}>
          <option value="">Nativo e token</option><option value="native">Nativo</option><option value="token">Token</option>
        </select>
        <div className="flex gap-2">
          <select className={sel + " flex-1"} value={maturity} onChange={reset(setMaturity)}>
            <option value="">Todos</option><option value="consolidated">Consolidados</option><option value="recent">Recentes</option><option value="unknown">Não classificados</option>
          </select>
          <select className={sel + " flex-1"} value={source} onChange={reset(setSource)}>
            <option value="">Fontes</option><option value="coingecko">CoinGecko</option><option value="coinmarketcap">CMC</option>
          </select>
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="font-mono text-[11px] uppercase text-muted-foreground">
            <tr>{["Ativo", "Rede", "Tipo", "Maturidade", "Preço", "Cap. mercado", "24h"].map((h) => <th key={h} className="px-3 py-2">{h}</th>)}</tr>
          </thead>
          <tbody>
            {q.data?.rows.map((r) => (
              <tr key={r.id} className="border-t hover:bg-muted/40">
                <td className="px-3 py-2">
                  <Link to="/ativos/$assetId" params={{ assetId: r.id }} className="hover:text-primary">
                    <span className="font-medium">{r.name}</span> <span className="font-mono text-xs text-muted-foreground">{r.symbol}</span>
                  </Link>
                </td>
                <td className="px-3 py-2 text-xs">{r.networks?.name}</td>
                <td className="px-3 py-2 font-mono text-xs">{r.asset_kind}</td>
                <td className="px-3 py-2 text-xs">{MATURITY_LABEL[r.maturity]}</td>
                <td className="px-3 py-2 font-mono text-xs">{fmtUsd(r.m?.price_usd)}</td>
                <td className="px-3 py-2 font-mono text-xs">{fmtUsd(r.m?.market_cap, true)}</td>
                <td className={`px-3 py-2 font-mono text-xs ${(r.m?.price_change_24h ?? 0) >= 0 ? "text-success" : "text-destructive"}`}>{fmtPct(r.m?.price_change_24h)}</td>
              </tr>
            ))}
            {q.data?.rows.length === 0 && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">Nenhum ativo encontrado.</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="mt-3 flex items-center justify-end gap-2 text-sm">
        <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</Button>
        <span className="font-mono text-xs">{page + 1} / {pages}</span>
        <Button size="sm" variant="outline" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Próxima</Button>
      </div>
    </>
  );
}
