import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  FlaskConical,
  Sparkles,
  Sliders,
  Search,
  X,
  Printer,
  TrendingUp,
  ShieldCheck,
  Code2,
  Layers,
  CheckCircle2,
  ChevronRight,
  Wallet,
  PlusCircle,
} from "lucide-react";
import { calculateAssetScore, AssetScoreBreakdown } from "@/lib/scoring";
import { fmtUsd, fmtPct } from "@/lib/data";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/laboratorio")({
  component: LaboratorioPage,
});

interface ScoredAsset {
  id: string;
  name: string;
  symbol: string;
  price_usd: number | null;
  market_cap: number | null;
  volume_24h: number | null;
  price_change_24h: number | null;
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
  const [selectedAsset, setSelectedAsset] = useState<ScoredAsset | null>(null);

  // Estados do formulário de aporte na carteira
  const [buyAmount, setBuyAmount] = useState<string>("");
  const [buyPrice, setBuyPrice] = useState<string>("");
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);

  const { data: rawData, isLoading } = useQuery({
    queryKey: ["lab_research_data_v5"],
    queryFn: async () => {
      const [assetsRes, obsRes, profilesRes, reposRes, linksRes, issuesRes] = await Promise.all([
        supabase.from("assets").select("id, name, symbol").order("symbol"),
        supabase.from("market_observations").select("asset_id, price_usd, market_cap, volume_24h, price_change_24h, observed_at").order("observed_at", { ascending: false }),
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
        price_usd: obs ? Number(obs.price_usd) : null,
        market_cap: obs ? Number(obs.market_cap) : null,
        volume_24h: obs ? Number(obs.volume_24h) : null,
        price_change_24h: obs ? Number(obs.price_change_24h) : null,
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

  const handleOpenAsset = (asset: ScoredAsset) => {
    setSelectedAsset(asset);
    setBuyAmount("");
    setBuyPrice(asset.price_usd ? String(asset.price_usd) : "");
    setSaveSuccess(false);
  };

  const handleSaveToPortfolio = () => {
    if (!selectedAsset) return;
    const amountNum = parseFloat(buyAmount);
    const priceNum = parseFloat(buyPrice);
    if (!amountNum || amountNum <= 0 || !priceNum || priceNum <= 0) {
      alert("Por favor, preencha uma quantidade e preço válidos!");
      return;
    }

    try {
      const STORAGE_KEY = "crypto_radar_portfolio_v1";
      const raw = localStorage.getItem(STORAGE_KEY);
      const currentList = raw ? JSON.parse(raw) : [];

      const newPosition = {
        id: crypto.randomUUID(),
        assetId: selectedAsset.id,
        name: selectedAsset.name,
        symbol: selectedAsset.symbol,
        amount: amountNum,
        buyPriceUsd: priceNum,
        boughtAt: new Date().toISOString(),
      };

      currentList.push(newPosition);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(currentList));

      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (e) {
      console.error("Erro ao salvar carteira:", e);
    }
  };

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
            Clique em qualquer ativo para ver o dossiê e <strong>adicionar à sua carteira</strong>.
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

      {/* Controles de Busca e Filtro */}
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

      {/* Tabela de Rankings */}
      <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-neutral-300">
            <thead className="border-b border-neutral-800 bg-neutral-950/50 text-xs uppercase text-neutral-400">
              <tr>
                <th className="px-4 py-3">Ranking & Ativo</th>
                <th className="px-4 py-3 text-center">Score Geral</th>
                <th className="px-4 py-3">Sinal Institucional</th>
                <th className="px-4 py-3">Preço / Cap</th>
                <th className="px-4 py-3">Breakdown dos 4 Pilares</th>
                <th className="px-4 py-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-neutral-500">
                    Processando algoritmo de inteligência institucional...
                  </td>
                </tr>
              ) : filteredAssets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-12 text-center text-neutral-500">
                    Nenhum ativo correspondeu aos parâmetros da tese.
                  </td>
                </tr>
              ) : (
                filteredAssets.map((asset, index) => {
                  const s = asset.score;
                  return (
                    <tr
                      key={asset.id}
                      onClick={() => handleOpenAsset(asset)}
                      className="hover:bg-neutral-800/60 transition cursor-pointer group"
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="font-mono text-xs text-neutral-500 w-6">
                            #{index + 1}
                          </span>
                          <div>
                            <div className="font-semibold text-white group-hover:text-emerald-400 transition">
                              {asset.name}
                            </div>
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

                      <td className="px-4 py-3 font-mono text-xs">
                        <div className="text-white">{fmtUsd(asset.price_usd)}</div>
                        <div className="text-[11px] text-neutral-400">{fmtUsd(asset.market_cap, true)}</div>
                      </td>

                      <td className="px-4 py-3 text-xs">
                        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 font-mono text-[11px] text-neutral-400">
                          <div>Mercado: <span className="text-white font-semibold">{s.marketScore}</span></div>
                          <div>Maturidade: <span className="text-white font-semibold">{s.fundamentalScore}</span></div>
                          <div>GitHub: <span className="text-white font-semibold">{s.devScore}</span></div>
                          <div>DeFi: <span className="text-white font-semibold">{s.defiScore}</span></div>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right">
                        <span className="inline-flex items-center gap-1 text-xs text-neutral-400 group-hover:text-emerald-400 transition">
                          Dossiê & Aporte <ChevronRight className="h-4 w-4" />
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL / GAVETA DO RELATÓRIO EXECUTIVO + REGISTRO DE COMPRA */}
      {selectedAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="relative w-full max-w-3xl rounded-2xl border border-neutral-800 bg-neutral-900 p-6 sm:p-8 shadow-2xl text-white space-y-6 max-h-[90vh] overflow-y-auto">
            {/* Fechar */}
            <button
              onClick={() => setSelectedAsset(null)}
              className="absolute right-4 top-4 rounded-lg p-2 text-neutral-400 hover:bg-neutral-800 hover:text-white transition"
            >
              <X className="h-5 w-5" />
            </button>

            {/* Cabeçalho */}
            <div className="border-b border-neutral-800 pb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="text-2xl font-black text-white">
                    {selectedAsset.name}
                  </h2>
                  <span className="font-mono text-xs px-2.5 py-1 rounded bg-neutral-800 text-neutral-300">
                    {selectedAsset.symbol}
                  </span>
                </div>
                <p className="text-xs text-neutral-400 mt-1">
                  Dossiê Institucional de Due Diligence & Tese Quantitativa
                </p>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-right">
                  <div className="text-[10px] text-neutral-400 uppercase tracking-wider">Score Geral</div>
                  <div className="text-2xl font-black text-emerald-400">
                    {selectedAsset.score.totalScore}<span className="text-xs text-neutral-500">/100</span>
                  </div>
                </div>
                <div
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-black uppercase tracking-wider ${
                    selectedAsset.score.signal === "FORTE COMPRA"
                      ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                      : selectedAsset.score.signal === "COMPRA MODERADA"
                      ? "bg-blue-500/20 text-blue-400 border border-blue-500/30"
                      : selectedAsset.score.signal === "NEUTRO"
                      ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                      : "bg-red-500/20 text-red-400 border border-red-500/30"
                  }`}
                >
                  {selectedAsset.score.signal}
                </div>
              </div>
            </div>

            {/* CAIXA DE REGISTRO DE COMPRA / APORTE NA CARTEIRA */}
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-emerald-400">
                  <Wallet className="h-4 w-4" />
                  <span>Comprei este ativo? Registrar na Minha Carteira</span>
                </div>
                {saveSuccess && (
                  <span className="text-xs font-semibold text-emerald-400 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Salvo na Carteira!
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[11px] text-neutral-400 block mb-1">
                    Quantidade de {selectedAsset.symbol} comprada:
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="Ex: 0.25"
                    value={buyAmount}
                    onChange={(e) => setBuyAmount(e.target.value)}
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-[11px] text-neutral-400 block mb-1">
                    Preço pago por moeda (USD):
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder="Ex: 78500"
                    value={buyPrice}
                    onChange={(e) => setBuyPrice(e.target.value)}
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div className="flex items-end">
                  <Button
                    onClick={handleSaveToPortfolio}
                    className="w-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs gap-1.5"
                  >
                    <PlusCircle className="h-3.5 w-3.5" />
                    Salvar na Carteira
                  </Button>
                </div>
              </div>
            </div>

            {/* Dados de Mercado */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-neutral-800 bg-neutral-950/40 p-3">
                <div className="text-[11px] text-neutral-400">Preço de Mercado</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {fmtUsd(selectedAsset.price_usd)}
                </div>
              </div>
              <div className="rounded-xl border border-neutral-800 bg-neutral-950/40 p-3">
                <div className="text-[11px] text-neutral-400">Cap. de Mercado</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {fmtUsd(selectedAsset.market_cap, true)}
                </div>
              </div>
              <div className="rounded-xl border border-neutral-800 bg-neutral-950/40 p-3">
                <div className="text-[11px] text-neutral-400">Volume 24h</div>
                <div className="text-base font-bold text-white mt-0.5">
                  {fmtUsd(selectedAsset.volume_24h, true)}
                </div>
              </div>
              <div className="rounded-xl border border-neutral-800 bg-neutral-950/40 p-3">
                <div className="text-[11px] text-neutral-400">Variação 24h</div>
                <div
                  className={`text-base font-bold mt-0.5 ${
                    (selectedAsset.price_change_24h ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"
                  }`}
                >
                  {fmtPct(selectedAsset.price_change_24h)}
                </div>
              </div>
            </div>

            {/* Desempenho nos 4 Pilares */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">
                Desempenho nos 4 Pilares de Decisão
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="rounded-xl border border-neutral-800 p-3 bg-neutral-950/30">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-neutral-400">Mercado</span>
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
                  </div>
                  <div className="text-lg font-bold text-white mt-1">
                    {selectedAsset.score.marketScore} <span className="text-[10px] text-neutral-500">/ 30</span>
                  </div>
                  <div className="w-full bg-neutral-800 h-1.5 rounded-full mt-2 overflow-hidden">
                    <div
                      className="bg-emerald-500 h-full rounded-full"
                      style={{ width: `${(selectedAsset.score.marketScore / 30) * 100}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-neutral-800 p-3 bg-neutral-950/30">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-neutral-400">Maturidade</span>
                    <ShieldCheck className="h-3.5 w-3.5 text-blue-400" />
                  </div>
                  <div className="text-lg font-bold text-white mt-1">
                    {selectedAsset.score.fundamentalScore} <span className="text-[10px] text-neutral-500">/ 25</span>
                  </div>
                  <div className="w-full bg-neutral-800 h-1.5 rounded-full mt-2 overflow-hidden">
                    <div
                      className="bg-blue-500 h-full rounded-full"
                      style={{ width: `${(selectedAsset.score.fundamentalScore / 25) * 100}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-neutral-800 p-3 bg-neutral-950/30">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-neutral-400">GitHub</span>
                    <Code2 className="h-3.5 w-3.5 text-purple-400" />
                  </div>
                  <div className="text-lg font-bold text-white mt-1">
                    {selectedAsset.score.devScore} <span className="text-[10px] text-neutral-500">/ 25</span>
                  </div>
                  <div className="w-full bg-neutral-800 h-1.5 rounded-full mt-2 overflow-hidden">
                    <div
                      className="bg-purple-500 h-full rounded-full"
                      style={{ width: `${(selectedAsset.score.devScore / 25) * 100}%` }}
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-neutral-800 p-3 bg-neutral-950/30">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-neutral-400">DeFi</span>
                    <Layers className="h-3.5 w-3.5 text-amber-400" />
                  </div>
                  <div className="text-lg font-bold text-white mt-1">
                    {selectedAsset.score.defiScore} <span className="text-[10px] text-neutral-500">/ 20</span>
                  </div>
                  <div className="w-full bg-neutral-800 h-1.5 rounded-full mt-2 overflow-hidden">
                    <div
                      className="bg-amber-500 h-full rounded-full"
                      style={{ width: `${(selectedAsset.score.defiScore / 20) * 100}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Parecer Executivo */}
            <div className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-5 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                Tese & Justificativas do Algoritmo
              </h4>
              <div className="space-y-1.5">
                {selectedAsset.score.rationale.map((r, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs text-neutral-300">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 mt-0.5 shrink-0" />
                    <span>{r}</span>
                  </div>
                ))}
              </div>

              <div className="pt-3 border-t border-neutral-800 text-xs text-neutral-400">
                <strong>Recomendação de Posicionamento:</strong>{" "}
                {selectedAsset.score.signal === "FORTE COMPRA"
                  ? "Ativo ideal para acúmulo contínuo (Holding) com alta segurança patrimonial e liquidez de saída garantida."
                  : selectedAsset.score.signal === "COMPRA MODERADA"
                  ? "Ativo em boa fase operacional, indicado para posições médias diversificadas."
                  : selectedAsset.score.signal === "NEUTRO"
                  ? "Ativo neutro ou estável. Mantenha caso já possua, mas evite novos aportes pesados sem novos catalisadores."
                  : "Ativo de alto risco especulativo. Não aprovado pelo modelo de due diligence institucional."}
              </div>
            </div>

            {/* Ações Inferiores */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <Button
                variant="outline"
                onClick={() => setSelectedAsset(null)}
                className="text-xs border-neutral-700 hover:bg-neutral-800 text-neutral-300"
              >
                Fechar
              </Button>
              <Button
                onClick={() => window.print()}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs gap-2"
              >
                <Printer className="h-3.5 w-3.5" />
                Imprimir Relatório
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}