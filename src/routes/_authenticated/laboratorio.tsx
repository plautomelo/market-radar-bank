import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  FlaskConical,
  Sparkles,
  Sliders,
  TrendingUp,
  Search,
} from "lucide-react";
import { calculateAssetScore, AssetScoreBreakdown } from "@/lib/scoring";

export const Route = createFileRoute("/_authenticated/laboratorio")({
  component: LaboratorioPage,
});

interface ScoredAsset {
  id: string;
  name: string;
  symbol: string;
  market_cap: number | null;
  volume_24h: number | null;
  maturity_status: string | null;
  genesis_date: string | null;
  has_whitepaper: boolean;
  github_stars: number | null;
  github_forks: number | null;
  github_last_pushed: string | null;
  defi_tvl_usd: number | null;
  quality_issues_count: number;
  score: AssetScoreBreakdown;
}

function LaboratorioPage() {
  const [filterSignal, setFilterSignal] = useState<string>("all");
  const [minScore, setMinScore] = useState<number>(0);
  const [searchTerm, setSearchTerm] = useState<string>("");

  const { data: rawData, isLoading } = useQuery({
    queryKey: ["lab_research_data_v3"],
    queryFn: async () => {
      const [assetsRes, obsRes, profilesRes, reposRes, linksRes, issuesRes] = await Promise.all([
        supabase.from("assets").select("id, name, symbol").order("symbol"),
        supabase.from("market_observations").select("asset_id, market_cap, volume_24h, observed_at").order("observed_at", { ascending: false }),
        supabase.from("project_profiles").select("asset_id, genesis_date, whitepaper_url, maturity_status"),
        supabase.from("development_repositories").select("asset_id, stars_count, forks_count, last_pushed_at"),
        supabase.from("protocol_asset_links").select("asset_id, protocol_id, protocols(tvl_usd)"),
        supabase.from("data_quality_issues").select("entity_id, resolution_status"),
      ]);

      return {
        assets: assetsRes.data || [],
        observations: obsRes.data || [],
        profiles: profilesRes.data || [],
        repos: reposRes.data || [],
        links: linksRes.data || [],
        issues: issuesRes.data || [],
      };
    },
  });

  const scoredAssets: ScoredAsset[] = useMemo(() => {
    if (!rawData) return [];

    const obsMap = new Map<string, any>();
    rawData.observations.forEach((o) => {
      if (o.asset_id && !obsMap.has(o.asset_id)) {
        obsMap.set(o.asset_id, o);
      }
    });

    const profilesMap = new Map<string, any>();
    rawData.profiles.forEach((p) => {
      if (p.asset_id) profilesMap.set(p.asset_id, p);
    });

    const reposMap = new Map<string, any>();
    rawData.repos.forEach((r) => {
      if (r.asset_id) reposMap.set(r.asset_id, r);
    });

    const tvlMap = new Map<string, number>();
    rawData.links.forEach((l: any) => {
      if (l.asset_id && l.protocols?.tvl_usd) {
        tvlMap.set(l.asset_id, (tvlMap.get(l.asset_id) || 0) + Number(l.protocols.tvl_usd));
      }
    });

    const issuesMap = new Map<string, number>();
    rawData.issues.forEach((i: any) => {
      if (i.entity_id && i.resolution_status === "open") {
        issuesMap.set(i.entity_id, (issuesMap.get(i.entity_id) || 0) + 1);
      }
    });

    return rawData.assets.map((a: any) => {
      const obs = obsMap.get(a.id);
      const profile = profilesMap.get(a.id);
      const repo = reposMap.get(a.id);
      const tvl = tvlMap.get(a.id) || null;
      const openIssues = issuesMap.get(a.id) || 0;

      const score = calculateAssetScore({
        name: a.name,
        symbol: a.symbol,
        marketCapUsd: obs ? Number(obs.market_cap) : null,
        volume24hUsd: obs ? Number(obs.volume_24h) : null,
        maturityStatus: profile?.maturity_status,
        genesisDate: profile?.genesis_date,
        hasWhitepaper: Boolean(profile?.whitepaper_url),
        githubStars: repo?.stars_count,
        githubForks: repo?.forks_count,
        githubLastPushed: repo?.last_pushed_at,
        defiTvlUsd: tvl,
        openQualityIssuesCount: openIssues,
      });

      return {
        id: a.id,
        name: a.name,
        symbol: a.symbol,
        market_cap: obs ? Number(obs.market_cap) : null,
        volume_24h: obs ? Number(obs.volume_24h) : null,
        maturity_status: profile?.maturity_status,
        genesis_date: profile?.genesis_date,
        has_whitepaper: Boolean(profile?.whitepaper_url),
        github_stars: repo?.stars_count,
        github_forks: repo?.forks_count,
        github_last_pushed: repo?.last_pushed_at,
        defi_tvl_usd: tvl,
        quality_issues_count: openIssues,
        score,
      };
    }).sort((x, y) => y.score.totalScore - x.score.totalScore);
  }, [rawData]);

  const filteredAssets = scoredAssets.filter((a) => {
    if (a.score.totalScore < minScore) return false;
    if (filterSignal !== "all" && a.score.signal !== filterSignal) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      return a.name.toLowerCase().includes(q) || a.symbol.toLowerCase().includes(q);
    }
    return true;
  });

  const strongBuyCount = scoredAssets.filter((a) => a.score.signal === "FORTE COMPRA").length;
  const buyCount = scoredAssets.filter((a) => a.score.signal === "COMPRA MODERADA").length;
  const neutralCount = scoredAssets.filter((a) => a.score.signal === "NEUTRO").length;
  const riskCount = scoredAssets.filter((a) => a.score.signal === "ALTO RISCO").length;

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FlaskConical className="h-6 w-6 text-emerald-400" />
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Laboratório de Pesquisa & Recomendações
            </h1>
          </div>
          <p className="text-sm text-neutral-400 mt-1">
            Motor de scoring quantitativo e sinais de investimento calculados sobre os 4 pilares de inteligência.
          </p>
        </div>
      </header>

      {/* Cards de Distribuição de Sinais */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <button
          onClick={() => setFilterSignal(filterSignal === "FORTE COMPRA" ? "all" : "FORTE COMPRA")}
          className={`rounded-xl border p-4 text-left transition ${
            filterSignal === "FORTE COMPRA"
              ? "border-emerald-400 bg-emerald-500/20"
              : "border-emerald-500/20 bg-emerald-500/5 hover:bg-emerald-500/10"
          }`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400">
            🟢 Forte Compra
          </span>
          <div className="mt-2 text-2xl font-bold text-white">{strongBuyCount}</div>
          <p className="text-xs text-neutral-500 mt-1">Score ≥ 78 pts</p>
        </button>

        <button
          onClick={() => setFilterSignal(filterSignal === "COMPRA MODERADA" ? "all" : "COMPRA MODERADA")}
          className={`rounded-xl border p-4 text-left transition ${
            filterSignal === "COMPRA MODERADA"
              ? "border-blue-400 bg-blue-500/20"
              : "border-blue-500/20 bg-blue-500/5 hover:bg-blue-500/10"
          }`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400">
            🔵 Compra Moderada
          </span>
          <div className="mt-2 text-2xl font-bold text-white">{buyCount}</div>
          <p className="text-xs text-neutral-500 mt-1">Score 60 a 77 pts</p>
        </button>

        <button
          onClick={() => setFilterSignal(filterSignal === "NEUTRO" ? "all" : "NEUTRO")}
          className={`rounded-xl border p-4 text-left transition ${
            filterSignal === "NEUTRO"
              ? "border-amber-400 bg-amber-500/20"
              : "border-amber-500/20 bg-amber-500/5 hover:bg-amber-500/10"
          }`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400">
            🟡 Neutro / Manter
          </span>
          <div className="mt-2 text-2xl font-bold text-white">{neutralCount}</div>
          <p className="text-xs text-neutral-500 mt-1">Score 42 a 59 pts</p>
        </button>

        <button
          onClick={() => setFilterSignal(filterSignal === "ALTO RISCO" ? "all" : "ALTO RISCO")}
          className={`rounded-xl border p-4 text-left transition ${
            filterSignal === "ALTO RISCO"
              ? "border-red-400 bg-red-500/20"
              : "border-red-500/20 bg-red-500/5 hover:bg-red-500/10"
          }`}
        >
          <span className="text-[10px] font-bold uppercase tracking-wider text-red-400">
            🔴 Alto Risco / Evitar
          </span>
          <div className="mt-2 text-2xl font-bold text-white">{riskCount}</div>
          <p className="text-xs text-neutral-500 mt-1">Score &lt; 42 pts</p>
        </button>
      </div>

      {/* Controles de Filtro e Busca */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-neutral-500" />
            <input
              type="text"
              placeholder="Buscar ativo por nome ou símbolo..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="rounded-lg border border-neutral-700 bg-neutral-800 pl-8 pr-3 py-1.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 w-64"
            />
          </div>

          <select
            value={filterSignal}
            onChange={(e) => setFilterSignal(e.target.value)}
            className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
          >
            <option value="all">Todos os Sinais ({scoredAssets.length})</option>
            <option value="FORTE COMPRA">🟢 Forte Compra ({strongBuyCount})</option>
            <option value="COMPRA MODERADA">🔵 Compra Moderada ({buyCount})</option>
            <option value="NEUTRO">🟡 Neutro ({neutralCount})</option>
            <option value="ALTO RISCO">🔴 Alto Risco ({riskCount})</option>
          </select>
        </div>

        <div className="flex items-center gap-3 text-xs text-neutral-400">
          <Sliders className="h-4 w-4 text-emerald-400" />
          <span>Nota Mínima: <strong className="text-white">{minScore} pts</strong></span>
          <input
            type="range"
            min="0"
            max="90"
            step="5"
            value={minScore}
            onChange={(e) => setMinScore(Number(e.target.value))}
            className="h-1.5 w-32 cursor-pointer appearance-none rounded-lg bg-neutral-700 accent-emerald-500"
          />
        </div>
      </div>

      {/* Tabela de Rankings e Scores */}
      <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-neutral-300">
            <thead className="border-b border-neutral-800 bg-neutral-950/50 text-xs uppercase text-neutral-400">
              <tr>
                <th className="px-4 py-3">Ranking & Ativo</th>
                <th className="px-4 py-3 text-center">Score Geral</th>
                <th className="px-4 py-3">Sinal Institucional</th>
                <th className="px-4 py-3">Breakdown dos 4 Pilares</th>
                <th className="px-4 py-3">Tese & Justificativas</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-neutral-500">
                    Processando algoritmo de inteligência institucional...
                  </td>
                </tr>
              ) : filteredAssets.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-12 text-center text-neutral-500">
                    Nenhum ativo correspondeu aos parâmetros da tese.
                  </td>
                </tr>
              ) : (
                filteredAssets.map((asset, index) => {
                  const s = asset.score;
                  return (
                    <tr key={asset.id} className="hover:bg-neutral-800/40 transition">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-xs text-neutral-500 w-6">
                            #{index + 1}
                          </span>
                          <div>
                            <div className="font-semibold text-white">{asset.name}</div>
                            <div className="text-xs text-neutral-400">{asset.symbol}</div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <div className="inline-flex flex-col items-center">
                          <span
                            className={`text-xl font-black ${
                              s.totalScore >= 78
                                ? "text-emerald-400"
                                : s.totalScore >= 60
                                ? "text-blue-400"
                                : s.totalScore >= 42
                                ? "text-amber-400"
                                : "text-red-400"
                            }`}
                          >
                            {s.totalScore}
                          </span>
                          <span className="text-[10px] text-neutral-500">/ 100</span>
                        </div>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold uppercase tracking-wider ${
                            s.signal === "FORTE COMPRA"
                              ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                              : s.signal === "COMPRA MODERADA"
                              ? "bg-blue-500/20 text-blue-400 border border-blue-500/30"
                              : s.signal === "NEUTRO"
                              ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                              : "bg-red-500/20 text-red-400 border border-red-500/30"
                          }`}
                        >
                          {s.signal}
                        </span>
                      </td>

                      <td className="px-4 py-3 text-xs">
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1 font-mono text-[11px] text-neutral-400">
                          <div className="flex items-center justify-between">
                            <span>Mercado:</span>
                            <span className="text-white font-semibold">{s.marketScore}/30</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span>Maturidade:</span>
                            <span className="text-white font-semibold">{s.fundamentalScore}/25</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span>GitHub:</span>
                            <span className="text-white font-semibold">{s.devScore}/25</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span>DeFi:</span>
                            <span className="text-white font-semibold">{s.defiScore}/20</span>
                          </div>
                          {s.penalty > 0 && (
                            <div className="col-span-2 text-red-400 font-semibold">
                              Penalidade de Risco: -{s.penalty} pts
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-xs text-neutral-300 max-w-sm">
                        <ul className="list-disc list-inside space-y-0.5 text-neutral-400">
                          {s.rationale.slice(0, 3).map((r, i) => (
                            <li key={i} className="truncate">{r}</li>
                          ))}
                        </ul>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}