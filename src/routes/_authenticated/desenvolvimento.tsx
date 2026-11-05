import { createFileRoute, Link } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, Stat } from "@/components/AppShell";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { ExternalLink, Coins } from "lucide-react";

export const Route = createFileRoute("/_authenticated/desenvolvimento")({
  head: () => ({ meta: [{ title: "Desenvolvimento & Engenharia — Crypto Radar" }] }),
  component: DesenvolvimentoPage,
});

const PAGE_SIZE = 25;
const selectStyle = "rounded-md border bg-input/30 px-2 py-2 text-sm";

function DesenvolvimentoPage() {
  const [search, setSearch] = useState("");
  const [language, setLanguage] = useState("");
  const [page, setPage] = useState(0);

  const filterOptions = useQuery({
    queryKey: ["repo-languages"],
    queryFn: async () => {
      const { data } = await supabase.from("development_repositories").select("language").limit(500);
      const langs = new Set<string>();
      for (const r of data ?? []) {
        if (r.language) langs.add(r.language);
      }
      return [...langs].sort();
    },
  });

  const reposQuery = useQuery({
    queryKey: ["repos-list", search, language, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      let query = supabase
        .from("development_repositories")
        .select(`id, repository_name, repository_owner, repository_url, language, asset_id, assets(id, name, symbol)`, { count: "exact" })
        .order("repository_name")
        .range(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE - 1);

      if (search.trim()) {
        const s = search.trim();
        query = query.or(`repository_name.ilike.%${s}%,repository_owner.ilike.%${s}%`);
      }
      if (language) {
        query = query.eq("language", language);
      }

      const { data, count, error } = await query;
      if (error) throw error;
      const rows = data ?? [];
      const ids = rows.map((r) => r.id);

      const snapshotMap = new Map<string, any>();
      if (ids.length) {
        const { data: snaps } = await supabase
          .from("development_snapshots")
          .select("repository_id, stars, forks, open_issues, collected_at")
          .in("repository_id", ids)
          .order("collected_at", { ascending: false });

        for (const s of snaps ?? []) {
          if (!snapshotMap.has(s.repository_id)) {
            snapshotMap.set(s.repository_id, s);
          }
        }
      }

      const combined = rows.map((r) => ({
        ...r,
        metrics: snapshotMap.get(r.id) ?? null,
      }));

      combined.sort((a, b) => (b.metrics?.stars ?? 0) - (a.metrics?.stars ?? 0));

      return {
        rows: combined,
        count: count ?? 0,
      };
    },
  });

  const statsQuery = useQuery({
    queryKey: ["repo-global-stats"],
    queryFn: async () => {
      const { data: repos } = await supabase.from("development_repositories").select("id, language");
      const { data: snaps } = await supabase.from("development_snapshots").select("stars, forks, open_issues");
      let totalStars = 0;
      let totalForks = 0;
      for (const s of snaps ?? []) {
        totalStars += s.stars ?? 0;
        totalForks += s.forks ?? 0;
      }
      return {
        totalRepos: repos?.length ?? 0,
        totalStars,
        totalForks,
      };
    },
  });

  const totalPages = Math.max(1, Math.ceil((reposQuery.data?.count ?? 0) / PAGE_SIZE));

  return (
    <>
      <PageHeader
        title="Desenvolvimento & Engenharia"
        subtitle={`Auditoria técnica contínua e saúde do código-fonte dos projetos via GitHub`}
      />

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Repositórios Monitorados" value={statsQuery.data?.totalRepos ?? 0} hint="Projetos auditados" />
        <Stat label="Estrelas no GitHub" value={statsQuery.data?.totalStars?.toLocaleString("pt-BR") ?? "0"} hint="Adoção pela comunidade" />
        <Stat label="Forks Totais" value={statsQuery.data?.totalForks?.toLocaleString("pt-BR") ?? "0"} hint="Desenvolvimento derivado" />
        <Stat label="Fonte" value="GitHub API" hint="Métricas oficiais" />
      </div>

      <div className="mb-4 grid gap-2 md:grid-cols-3">
        <Input
          className="md:col-span-2"
          placeholder="Buscar repositório ou organização (ex: bitcoin, ethereum, solana)…"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />

        <select
          className={selectStyle}
          value={language}
          onChange={(e) => {
            setLanguage(e.target.value);
            setPage(0);
          }}
        >
          <option value="">Todas as linguagens</option>
          {filterOptions.data?.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-x-auto rounded-lg border bg-card">
        <table className="w-full text-left text-sm">
          <thead className="font-mono text-[11px] uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5">Ativo Vinculado</th>
              <th className="px-3 py-2.5">Repositório</th>
              <th className="px-3 py-2.5">Linguagem</th>
              <th className="px-3 py-2.5 font-mono">Estrelas ⭐</th>
              <th className="px-3 py-2.5 font-mono">Forks 🍴</th>
              <th className="px-3 py-2.5 font-mono">Issues 🐞</th>
              <th className="px-3 py-2.5 text-right">GitHub</th>
            </tr>
          </thead>
          <tbody>
            {reposQuery.data?.rows.map((r) => {
              const a = (r as any).assets;
              return (
                <tr key={r.id} className="border-t hover:bg-muted/40">
                  <td className="px-3 py-2.5 text-xs">
                    {a ? (
                      <Link
                        to="/ativos/$assetId"
                        params={{ assetId: a.id }}
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        <Coins className="h-3 w-3" />
                        {a.name} ({a.symbol})
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="font-mono text-sm font-medium text-foreground">
                      {r.repository_owner}/{r.repository_name}
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-xs">
                    {r.language ? (
                      <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                        {r.language}
                      </span>
                    ) : (
                      <span className="text-muted-foreground/60">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs font-semibold text-foreground">
                    {r.metrics?.stars?.toLocaleString("pt-BR") ?? "—"}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">
                    {r.metrics?.forks?.toLocaleString("pt-BR") ?? "—"}
                  </td>
                  <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">
                    {r.metrics?.open_issues?.toLocaleString("pt-BR") ?? "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right text-xs">
                    <a
                      href={r.repository_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 font-mono text-primary hover:underline"
                    >
                      Acessar <ExternalLink className="h-3 w-3" />
                    </a>
                  </td>
                </tr>
              );
            })}
            {reposQuery.data?.rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">
                  Nenhum repositório sincronizado ainda. Acesse <strong>Fontes de Dados</strong> e clique em <strong>Sincronizar repositórios</strong>.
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