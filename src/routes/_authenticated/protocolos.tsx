import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { fmtUsd } from "@/lib/data";
import { ExternalLink, Coins } from "lucide-react";

export const Route = createFileRoute("/_authenticated/protocolos")({
  head: () => ({ meta: [{ title: "Protocolos e DeFi — Crypto Radar" }] }),
  component: ProtocolosPage,
});

const PAGE_SIZE = 25;
const selectStyle = "rounded-md border bg-input/30 px-2 py-2 text-sm";

function ProtocolosPage() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [chain, setChain] = useState("");
  const [page, setPage] = useState(0);

  const filterOptions = useQuery({
    queryKey: ["protocol-filter-options"],
    queryFn: async () => {
      const { data } = await supabase.from("protocols").select("category, blockchain").limit(500);
      const cats = new Set<string>();
      const chains = new Set<string>();
      for (const r of data ?? []) {
        if (r.category) cats.add(r.category);
        if (r.blockchain) chains.add(r.blockchain);
      }
      return {
        categories: [...cats].sort(),
        chains: [...chains].sort(),
      };
    },
  });

  const protocolsQuery = useQuery({
    queryKey: ["protocols-list", search, category, chain, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const s = search.trim();
      let query = supabase
        .from("protocols")
        .select(`id, name, slug, category, blockchain, website, description, provider_protocol_id`, { count: "exact" })
        .order("name")
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

      if (s) {
        query = query.or(`name.ilike.%${s}%,slug.ilike.%${s}%,category.ilike.%${s}%`);
      }
      if (category) query = query.eq("category", category);
      if (chain) query = query.eq("blockchain", chain);

      const { data, count, error } = await query;
      if (error) throw error;
      const rows = data ?? [];
      const ids = rows.map((r) => r.id);

      const latestTvlMap = new Map<string, number | null>();
      if (ids.length) {
        const { data: snaps } = await supabase
          .from("protocol_snapshots")
          .select("protocol_id, tvl_usd, observed_at")
          .in("protocol_id", ids)
          .order("observed_at", { ascending: false });

        for (const snap of snaps ?? []) {
          if (!latestTvlMap.has(snap.protocol_id)) {
            latestTvlMap.set(snap.protocol_id, snap.tvl_usd);
          }
        }
      }

      const assetLinkMap = new Map<string, { assetId: string; name: string; symbol: string }>();
      if (ids.length) {
        const { data: links } = await supabase
          .from("protocol_asset_links")
          .select("protocol_id, asset_id, assets(id, name, symbol)")
          .in("protocol_id", ids);

        for (const l of links ?? []) {
          const a = (l as any).assets;
          if (a && !assetLinkMap.has(l.protocol_id)) {
            assetLinkMap.set(l.protocol_id, { assetId: a.id, name: a.name, symbol: a.symbol });
          }
        }
      }

      const combined = rows.map((r) => ({
        ...r,
        tvl: latestTvlMap.get(r.id) ?? null,
        linkedAsset: assetLinkMap.get(r.id) ?? null,
      }));

      combined.sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0));

      return {
        rows: combined,
        count: count ?? 0,
      };
    },
  });

  const totalPages = Math.max(1, Math.ceil((protocolsQuery.data?.count ?? 0) / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Protocolos e DeFi"
        subtitle={`Rastreamento institucional de TVL e liquidez via DefiLlama (${protocolsQuery.data?.count ?? 0} protocolos cadastrados)`}
      />

      <div className="mb-4 grid gap-2 md:grid-cols-4">
        <Input
          className="md:col-span-2"
          placeholder="Buscar protocolo por nome, slug ou categoria…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />

        <select
          className={selectStyle}
          value={category}
          onChange={(e) => {
            setCategory(e.target.value);
            setPage(0);
          }}
        >
          <option value="">Todas as categorias</option>
          {filterOptions.data?.categories.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          className={selectStyle}
          value={chain}
          onChange={(e) => {
            setChain(e.target.value);
            setPage(0);
          }}
        >
          <option value="">Todas as blockchains</option>
          {filterOptions.data?.chains.map((ch) => (
            <option key={ch} value={ch}>
              {ch}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="font-mono text-[11px] uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5">Protocolo</th>
              <th className="px-3 py-2.5">Categoria</th>
              <th className="px-3 py-2.5">Blockchain</th>
              <th className="px-3 py-2.5">TVL (USD)</th>
              <th className="px-3 py-2.5">Token Vinculado</th>
              <th className="px-3 py-2.5 text-right">Links</th>
            </tr>
          </thead>
          <tbody>
            {protocolsQuery.data?.rows.map((p) => (
              <tr key={p.id} className="border-t hover:bg-muted/40">
                <td className="px-3 py-2.5">
                  <div className="font-medium text-foreground">{p.name}</div>
                  <div className="font-mono text-xs text-muted-foreground">{p.slug}</div>
                </td>
                <td className="px-3 py-2.5 text-xs">
                  <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                    {p.category ?? "DeFi"}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-xs text-muted-foreground">{p.blockchain}</td>
                <td className="px-3 py-2.5 font-mono text-xs font-semibold text-foreground">
                  {fmtUsd(p.tvl, true)}
                </td>
                <td className="px-3 py-2.5 text-xs">
                  {p.linkedAsset ? (
                    <Link
                      to="/ativos/$assetId"
                      params={{ assetId: p.linkedAsset.assetId }}
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                    >
                      <Coins className="h-3 w-3" />
                      {p.linkedAsset.name} ({p.linkedAsset.symbol})
                    </Link>
                  ) : (
                    <span className="text-muted-foreground/60">—</span>
                  )}
                </td>
                <td className="px-3 py-2.5 text-right text-xs">
                  <div className="flex items-center justify-end gap-2">
                    {p.website && (
                      <a
                        href={p.website}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-muted-foreground hover:text-primary"
                        title="Site oficial"
                      >
                        Site
                      </a>
                    )}
                    <a
                      href={`https://defillama.com/protocol/${p.slug}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 text-xs text-primary hover:underline"
                      title="Ver na DefiLlama"
                    >
                      DefiLlama <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </td>
              </tr>
            ))}
            {protocolsQuery.data?.rows.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-muted-foreground">
                  Nenhum protocolo encontrado. Acesse <strong>Fontes de Dados</strong> para sincronizar os protocolos da DefiLlama.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-3 flex items-center justify-between text-sm">
        <div className="text-xs text-muted-foreground">
          Página {page + 1} de {totalPages}
        </div>
        <div className="flex gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={page === 0}
            onClick={() => setPage((prev) => Math.max(0, prev - 1))}
          >
            Anterior
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={page + 1 >= totalPages}
            onClick={() => setPage((prev) => prev + 1)}
          >
            Próxima
          </Button>
        </div>
      </div>
    </>
  );
}