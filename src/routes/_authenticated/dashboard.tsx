import { InvestmentDisclaimerBanner } from "@/components/InvestmentDisclaimerBanner";
import { useLiveCryptoPrices } from "@/lib/live-prices";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo, useEffect } from "react";
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Flame,
  ArrowUpRight,
  ArrowDownRight,
  PieChart as PieChartIcon,
  Radar,
  PlusCircle,
  Eye,
  EyeOff,
  ExternalLink,
  ChevronRight,
  AlertCircle,
  Sparkles,
  DollarSign,
  Activity,
  Layers,
} from "lucide-react";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  BarChart,
  Bar,
  XAxis,
  YAxis,
} from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { formatObservedAt } from "@/lib/date-freshness";
import { getUsdRateInfo } from "@/lib/data";
import { fmtUsd, fmtPct, useUserCurrency, getUsdToBrlRate, getCoinGeckoUrl, getStoredPortfolio, PortfolioPosition, syncPortfolioWithCloud } from "@/lib/data";
import { normalizeBuyPriceUsd } from "@/lib/portfolio-math";
import { getAllB3AssetsMap, B3Stock } from "@/lib/b3";
import { calculateAssetScore, AssetScoreBreakdown } from "@/lib/scoring";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/dashboard")({
  head: () => ({ meta: [{ title: "Dashboard Executivo - Longevitys Bank" }] }),
  component: Dashboard,
});

interface ScoredAsset {
  id: string;
  name: string;
  symbol: string;
  slug: string | null;
  price_usd: number | null;
  market_cap: number | null;
  volume_24h: number | null;
  price_change_24h: number | null;
  observed_at?: string | null;
  network_name: string | null;
  maturity_status: string | null;
  score: AssetScoreBreakdown;
}

const PALETTE = [
  "#10b981", // Emerald
  "#3b82f6", // Blue
  "#f59e0b", // Amber
  "#8b5cf6", // Purple
  "#ec4899", // Pink
  "#06b6d4", // Cyan
  "#64748b", // Slate
];

function Dashboard() {
  const [positions, setPositions] = useState<PortfolioPosition[]>([]);
  const [hideValues, setHideValues] = useState<boolean>(false);
  const { data: liveMap } = useLiveCryptoPrices();
  const userCur = useUserCurrency();
  const rate = getUsdToBrlRate();

  useEffect(() => {
    syncPortfolioWithCloud().then((items) => setPositions(items));
  }, []);

  // Busca dados unificados de ativos (sem market_observations — preços vêm da CoinGecko ao vivo)
  const { data: rawData, isLoading } = useQuery({
    queryKey: ["radar_unified_data_v3"],
    queryFn: async () => {
      const [assetsRes, profilesRes] = await Promise.all([
        supabase.from("assets").select("id, name, symbol, slug, networks(name)").order("symbol"),
        supabase.from("project_profiles").select("asset_id, maturity_status"),
      ]);

      return {
        assets: assetsRes.data || [],
        observations: [] as any[], // preços vêm de liveMap agora
        profiles: profilesRes.data || [],
      };
    },
    refetchInterval: 30000,
  });

  // Mapa com a cotação mais recente de cada ativo (CoinGecko ao vivo, indexado por asset_id via símbolo)
  const latestMarket = useMemo(() => {
    const map = new Map<string, any>();
    if (!rawData || !liveMap) return map;
    rawData.assets.forEach((a: any) => {
      const sym = (a.symbol || "").toUpperCase();
      const live = liveMap.get(sym);
      if (live) {
        map.set(a.id, {
          asset_id: a.id,
          price_usd: live.price_usd,
          market_cap: live.market_cap,
          volume_24h: live.volume_24h,
          price_change_24h: live.price_change_24h,
          observed_at: live.observed_at,
        });
      }
    });
    return map;
  }, [rawData, liveMap]);

  // Ativos calculados pelo algoritmo quantitativo do Radar
  const scoredAssets: ScoredAsset[] = useMemo(() => {
    if (!rawData) return [];

    return rawData.assets.map((a: any) => {
      const obs = latestMarket.get(a.id);
      const score = calculateAssetScore({
        name: a.name,
        symbol: a.symbol,
        marketCapUsd: obs ? Number(obs.market_cap) : null,
        volume24hUsd: obs ? Number(obs.volume_24h) : null,
      });

      return {
        id: a.id,
        name: a.name,
        symbol: a.symbol,
        slug: a.slug || null,
        network_name: a.networks?.name || "Nativa",
        price_usd: obs ? Number(obs.price_usd) : null,
        market_cap: obs ? Number(obs.market_cap) : null,
        volume_24h: obs ? Number(obs.volume_24h) : null,
        price_change_24h: obs ? Number(obs.price_change_24h) : null,
        observed_at: obs?.observed_at || null,
        maturity_status: null,
        score,
      };
    });
  }, [rawData, latestMarket]);

  // Data da última observação/coleta do CoinGecko
  const latestCoinGeckoDate = useMemo(() => {
    if (!rawData?.observations?.length) return null;
    const firstWithDate = rawData.observations.find((o) => o?.observed_at);
    if (!firstWithDate?.observed_at) return null;
    return new Date(firstWithDate.observed_at).toLocaleString("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
    });
  }, [rawData]);

  // Mapeamento de todos os ativos da B3 (painel + universo de ações e FIIs)
  const b3AssetsMap = useMemo(() => {
    try {
      return getAllB3AssetsMap();
    } catch {
      return new Map<string, B3Stock>();
    }
  }, []);

  // Ativo Destaque de Decisão (Alpha Pick do Radar com Maior Score e Sinal Forte)
  const topAlphaAsset = useMemo(() => {
    if (scoredAssets.length === 0) return null;
    return [...scoredAssets].sort((a, b) => b.score.totalScore - a.score.totalScore)[0];
  }, [scoredAssets]);

  // Cálculos consolidados da Carteira do Usuário
  const portfolioSummary = useMemo(() => {
    let totalInvested = 0;
    let totalCurrent = 0;

    const items = positions.map((p) => {
      const symUpper = p.symbol ? p.symbol.toUpperCase() : "";
      const b3Asset = b3AssetsMap.get(symUpper) || b3AssetsMap.get(p.assetId?.toUpperCase());
      const isB3 =
        p.marketCategory === "ACAO" ||
        p.marketCategory === "FII" ||
        p.id?.startsWith("b3_") ||
        Boolean(b3Asset);

      const normalizedBuyPriceUsd = normalizeBuyPriceUsd(p, rate);

      let currentPriceUsd = normalizedBuyPriceUsd;
      let isFallbackPrice = false;
      if (isB3) {
        if (b3Asset && b3Asset.current_price > 0) {
          currentPriceUsd = b3Asset.current_price / rate;
          // Se não houver cotação ao vivo no cache local, é preço de catálogo (fallback)
          const liveStored = typeof window !== "undefined" ? localStorage.getItem("b3_live_market_quotes_v1") : null;
          const quotes = liveStored ? JSON.parse(liveStored) : {};
          if (!quotes[b3Asset.ticker]) {
            isFallbackPrice = true;
          }
        } else {
          isFallbackPrice = true;
        }
      } else {
        const m = latestMarket.get(p.assetId);
        if (m && m.price_usd) {
          currentPriceUsd = Number(m.price_usd);
        } else {
          isFallbackPrice = true;
        }
      }

      const invested = (p.amount || 0) * normalizedBuyPriceUsd;
      const currentValue = (p.amount || 0) * currentPriceUsd;
      const pnlUsd = currentValue - invested;
      const pnlPct = invested > 0 ? (pnlUsd / invested) * 100 : 0;

      totalInvested += invested;
      totalCurrent += currentValue;

      return {
        ...p,
        isB3,
        isFallbackPrice,
        normalizedBuyPrice: normalizedBuyPriceUsd,
        currentPrice: currentPriceUsd,
        invested,
        currentValue,
        pnlUsd,
        pnlPct,
      };
    });

    const totalPnlUsd = totalCurrent - totalInvested;
    const totalPnlPct = totalInvested > 0 ? (totalPnlUsd / totalInvested) * 100 : 0;

    // Dados para o Gráfico de Pizza / Alocação
    const allocationData = items.map((it) => ({
      name: it.symbol,
      value: it.currentValue > 0 ? parseFloat(it.currentValue.toFixed(2)) : parseFloat(it.invested.toFixed(2)),
    }));

    return {
      items,
      totalInvested,
      totalCurrent,
      totalPnlUsd,
      totalPnlPct,
      allocationData,
    };
  }, [positions, latestMarket, b3AssetsMap, rate]);

  // Top 5 Ativos do Radar por Score
  const topRadarAssets = useMemo(() => {
    return [...scoredAssets]
      .sort((a, b) => b.score.totalScore - a.score.totalScore)
      .slice(0, 5);
  }, [scoredAssets]);

  const hasPortfolio = positions.length > 0;

  return (
    <div className="space-y-6">
      <InvestmentDisclaimerBanner />
      {/* HEADER EXECUTIVO ESTILO PRIVATE BANK */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-neutral-800 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black text-white tracking-tight">
              Visão Patrimonial & Terminal de Decisão
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-400 border border-emerald-500/20">
              <Sparkles className="h-3 w-3" /> Radar Ativo
            </span>
          </div>
          <p className="text-xs text-neutral-400 mt-1">
            Gestão consolidada de patrimônio em criptoativos, termômetro estratégico e oportunidades quantitativas.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setHideValues(!hideValues)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-800/80 hover:bg-neutral-700 px-3 py-1.5 text-xs text-neutral-300 transition"
            title={hideValues ? "Mostrar valores" : "Ocultar valores"}
          >
            {hideValues ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            <span>{hideValues ? "Mostrar Valores" : "Ocultar Valores"}</span>
          </button>

          <Link
            to="/ativos"
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-white shadow-lg shadow-emerald-900/30 transition"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Novo Aporte
          </Link>
        </div>
      </header>

      {/* BLOCO 1: CARDS DE PATRIMÔNIO (ESTILO CONTA BANCÁRIA) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Saldo Consolidado */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/80 p-5 shadow-lg relative overflow-hidden">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Patrimônio Total</span>
            <Wallet className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-white font-mono tracking-tight">
              {hideValues
                ? "••••••••"
                : hasPortfolio
                ? fmtUsd(portfolioSummary.totalCurrent)
                : fmtUsd(0)}
            </div>
            <p className="text-[11px] text-neutral-400 mt-1">
              {(() => {
                const info = getUsdRateInfo();
                return (
                  <>
                    Moeda ativa: <strong className="text-neutral-200">{userCur}</strong> (
                    {info.isFallback
                      ? "Câmbio de referência: R$ 5,50 (valor fixo)"
                      : `Dólar oficial: R$ ${rate.toFixed(2)}`}
                    ){" "}
                    {info.isFallback && (
                      <span className="ml-1 inline-block rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 px-1 py-0.2 text-[9px] font-bold">
                        OFFLINE / ESTIMADO
                      </span>
                    )}
                  </>
                );
              })()}
            </p>
          </div>
        </div>

        {/* Card 2: Lucro / Prejuízo Acumulado */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/80 p-5 shadow-lg">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Retorno Acumulado (P&L)</span>
            {portfolioSummary.totalPnlUsd >= 0 ? (
              <TrendingUp className="h-4 w-4 text-emerald-400" />
            ) : (
              <TrendingDown className="h-4 w-4 text-red-400" />
            )}
          </div>
          <div className="mt-3">
            <div
              className={`text-2xl font-black font-mono tracking-tight ${
                !hasPortfolio
                  ? "text-neutral-400"
                  : portfolioSummary.totalPnlUsd >= 0
                  ? "text-emerald-400"
                  : "text-red-400"
              }`}
            >
              {hideValues
                ? "••••••••"
                : hasPortfolio
                ? `${portfolioSummary.totalPnlUsd >= 0 ? "+" : ""}${fmtUsd(portfolioSummary.totalPnlUsd)}`
                : "—"}
            </div>
            <div className="flex items-center gap-2 mt-1">
              {hasPortfolio && (
                <span
                  className={`inline-flex items-center text-xs font-bold ${
                    portfolioSummary.totalPnlPct >= 0 ? "text-emerald-400" : "text-red-400"
                  }`}
                >
                  {fmtPct(portfolioSummary.totalPnlPct)}
                </span>
              )}
              <span className="text-[11px] text-neutral-400">
                {hasPortfolio ? "sobre o capital alocado" : "Nenhum ativo lançado ainda"}
              </span>
            </div>
          </div>
        </div>

        {/* Card 3: Capital Investido */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/80 p-5 shadow-lg">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Capital Aportado</span>
            <DollarSign className="h-4 w-4 text-neutral-400" />
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black text-white font-mono tracking-tight">
              {hideValues
                ? "••••••••"
                : hasPortfolio
                ? fmtUsd(portfolioSummary.totalInvested)
                : fmtUsd(0)}
            </div>
            <p className="text-[11px] text-neutral-400 mt-1">
              {hasPortfolio
                ? `${positions.length} ${positions.length === 1 ? "posição aberta" : "posições abertas"}`
                : "Aguardando seu primeiro aporte"}
            </p>
          </div>
        </div>

        {/* Card 4: Termômetro Estratégico Global */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/80 p-5 shadow-lg">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Diretriz do Termômetro</span>
            <Flame className="h-4 w-4 text-amber-400" />
          </div>
          <div className="mt-3">
            <div className="text-lg font-black text-emerald-400 tracking-tight">
              {hasPortfolio ? "POSIÇÃO ESTRATÉGICA ATIVA" : "PRONTO PARA ALOCAÇÃO"}
            </div>
            <p className="text-[11px] text-neutral-400 mt-1 leading-snug">
              {hasPortfolio
                ? "Mantenha disciplina no DCA dos ativos com score acima de 75 pontos."
                : "Selecione ativos com sinal 'Qualidade muito alta' no radar para iniciar."}
            </p>
          </div>
        </div>
      </section>

      {/* BLOCO 2: RADAR DE DECISÃO & ALERTA ALPHA DE ALTO PODER DE DECISÃO */}
      {topAlphaAsset && (
        <section className="rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-950/40 via-neutral-900 to-neutral-900 p-6 shadow-xl">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-3 py-0.5 text-xs font-black uppercase tracking-wider text-emerald-300 border border-emerald-500/30">
                  <Flame className="h-3.5 w-3.5 text-emerald-400" /> Qualidade muito alta
                </span>
                <span className="text-xs text-neutral-400 font-mono">
                  Score de Longevidade: <strong className="text-emerald-400">{topAlphaAsset.score.totalScore}/100</strong>
                </span>
                <span className="text-[10px] text-neutral-400 font-mono">
                   Preco ao vivo - CoinGecko
                </span>
              </div>

              <div>
                <h2 className="text-2xl font-black text-white flex items-center gap-3">
                  <span>{topAlphaAsset.name}</span>
                  <span className="font-mono text-sm px-2 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700">
                    {topAlphaAsset.symbol}
                  </span>
                  <span className="text-emerald-400 text-xl font-bold font-mono">
                    {fmtUsd(topAlphaAsset.price_usd)}
                  </span>
                </h2>
                <p className="text-xs text-neutral-300 mt-1 leading-relaxed">
                  Este ativo lidera o ranking quantitativo com os melhores fundamentos de rede, liquidez e resiliência de mercado. Classificado como <strong className="text-emerald-400 font-semibold">{topAlphaAsset.score.signal === "FORTE COMPRA" ? "Qualidade muito alta" : topAlphaAsset.score.signal === "COMPRA MODERADA" ? "Qualidade alta" : topAlphaAsset.score.signal === "NEUTRO" ? "Qualidade moderada" : "Alto risco"}</strong> pelo score de longevidade.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/ativos"
                  className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-bold text-white transition shadow-md"
                >
                  Ver Dossiê e Aportar <ChevronRight className="h-4 w-4" />
                </Link>

                <a
                  href={getCoinGeckoUrl(topAlphaAsset.slug, topAlphaAsset.name, topAlphaAsset.symbol)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-800 hover:bg-neutral-700 px-3 py-2 text-xs font-semibold text-neutral-200 transition"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-emerald-400" />
                  Conferir no CoinGecko
                </a>

                <a
                  href={`https://www.binance.com/pt-BR/trade/${topAlphaAsset.symbol}_USDT`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-700 bg-neutral-800 hover:bg-neutral-700 px-3 py-2 text-xs font-semibold text-amber-300 transition"
                >
                  <ExternalLink className="h-3.5 w-3.5 text-amber-400" />
                  Binance
                </a>
              </div>
            </div>

            {/* Painel de Métricas Rápidas do Ativo Alpha */}
            <div className="grid grid-cols-2 gap-3 lg:w-72 bg-neutral-950/70 p-4 rounded-xl border border-neutral-800 font-mono text-xs">
              <div>
                <span className="text-[10px] text-neutral-500 uppercase block">Market Cap</span>
                <span className="font-bold text-white">{fmtUsd(topAlphaAsset.market_cap, true)}</span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-500 uppercase block">Volume 24h</span>
                <span className="font-bold text-white">{fmtUsd(topAlphaAsset.volume_24h, true)}</span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-500 uppercase block">Variação 24h</span>
                <span
                  className={`font-bold ${
                    (topAlphaAsset.price_change_24h ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"
                  }`}
                >
                  {fmtPct(topAlphaAsset.price_change_24h)}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-neutral-500 uppercase block">Rede</span>
                <span className="font-bold text-neutral-300">{topAlphaAsset.network_name}</span>
              </div>
              <div className="col-span-2 pt-1 border-t border-neutral-800/80">
                {(() => {
                  const f = formatObservedAt(topAlphaAsset.observed_at);
                  return (
                    <span className={`inline-block text-[10px] font-mono px-2 py-0.5 rounded border ${
                      f.isAmber
                        ? "bg-amber-500/15 border-amber-500/30 text-amber-300 font-bold"
                        : "bg-neutral-800 border-neutral-700 text-neutral-400"
                    }`}>
                      🕒 {f.text}
                    </span>
                  );
                })()}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* BLOCO 3: GRÁFICOS & DISTRIBUIÇÃO PATRIMONIAL */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gráfico 1: Composição da Carteira / Alocação */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
            <div className="flex items-center gap-2">
              <PieChartIcon className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">Alocação por Ativo na Carteira</h3>
            </div>
            <Link to="/relatorios" className="text-xs text-emerald-400 hover:underline">
              Ver Carteira Completa →
            </Link>
          </div>

          {!hasPortfolio ? (
            <div className="py-12 text-center text-xs text-neutral-400 space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-neutral-800 text-neutral-400">
                <Wallet className="h-6 w-6" />
              </div>
              <p>Nenhuma compra registrada para gerar a pizza de alocação.</p>
              <Link
                to="/ativos"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
              >
                <PlusCircle className="h-3.5 w-3.5" /> Adicionar Primeiro Ativo
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 items-center gap-4">
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={portfolioSummary.allocationData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={80}
                      paddingAngle={3}
                    >
                      {portfolioSummary.allocationData.map((_, idx) => (
                        <Cell key={`cell-${idx}`} fill={PALETTE[idx % PALETTE.length]} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: any) => [fmtUsd(val), "Alocação"]}
                      contentStyle={{ backgroundColor: "#171717", borderColor: "#262626", borderRadius: "8px" }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              {/* Legenda de Alocação */}
              <div className="space-y-2 text-xs">
                {portfolioSummary.items.map((it, idx) => {
                  const share = portfolioSummary.totalCurrent > 0
                    ? ((it.currentValue / portfolioSummary.totalCurrent) * 100).toFixed(1)
                    : "0.0";
                  return (
                    <div key={it.id || idx} className="flex items-center justify-between font-mono">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: PALETTE[idx % PALETTE.length] }}
                        />
                        <span className="font-bold text-white">{it.symbol}</span>
                      </div>
                      <div className="text-neutral-400">
                        <span className="text-white font-semibold">{share}%</span>
                        <span className="ml-2 text-neutral-500">({fmtUsd(it.currentValue)})</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Gráfico 2: Top 5 Radar Institucional */}
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-5 space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
            <div className="flex items-center gap-2">
              <Radar className="h-4 w-4 text-emerald-400" />
              <h3 className="text-sm font-bold text-white">Top 5 Scores Institucionais</h3>
            </div>
            <Link to="/ativos" className="text-xs text-emerald-400 hover:underline">
              Explorar Radar →
            </Link>
          </div>

          <div className="space-y-2.5">
            {topRadarAssets.map((asset) => (
              <div
                key={asset.id}
                className="flex items-center justify-between rounded-lg border border-neutral-800/80 bg-neutral-950/40 p-2.5 hover:border-neutral-700 transition"
              >
                <div className="flex items-center gap-3">
                  <div className="h-8 w-8 rounded-lg bg-neutral-800 flex items-center justify-center font-bold text-white text-xs font-mono">
                    {asset.symbol.slice(0, 3)}
                  </div>
                  <div>
                    <div className="font-semibold text-white text-xs flex items-center gap-1.5">
                      <span>{asset.name}</span>
                      <a
                        href={getCoinGeckoUrl(asset.slug, asset.name, asset.symbol)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-neutral-500 hover:text-emerald-400 transition"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] text-neutral-400 font-mono">
                        {fmtUsd(asset.price_usd)}
                      </span>
                      {(() => {
                        const f = formatObservedAt(asset.observed_at);
                        return (
                          <span className={`text-[9px] font-mono px-1 py-0.2 rounded ${
                            f.isAmber ? "text-amber-400 bg-amber-500/10 border border-amber-500/20" : "text-neutral-500"
                          }`}>
                            {f.text}
                          </span>
                        );
                      })()}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div className="text-xs font-bold font-mono text-emerald-400">
                      {asset.score.totalScore}/100
                    </div>
                    <div
                      className={`text-[10px] font-mono ${
                        (asset.price_change_24h ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"
                      }`}
                    >
                      {fmtPct(asset.price_change_24h)}
                    </div>
                  </div>

                  <span
                    className={`rounded-lg px-2 py-0.5 text-[10px] font-black uppercase tracking-wider border ${
                      asset.score.signal === "FORTE COMPRA"
                        ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/30"
                        : "bg-blue-500/20 text-blue-300 border-blue-500/30"
                    }`}
                  >
                    {asset.score.signal === "FORTE COMPRA"
                      ? "Qualidade muito alta"
                      : asset.score.signal === "COMPRA MODERADA"
                      ? "Qualidade alta"
                      : asset.score.signal === "NEUTRO"
                      ? "Qualidade moderada"
                      : "Alto risco"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* BLOCO 4: MINHA CARTEIRA ATIVA (MINI TERMINAL BANCÁRIO) */}
      <section className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-5 space-y-4">
        <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
          <div>
            <h3 className="text-sm font-bold text-white">Extrato de Posições da Minha Carteira</h3>
            <p className="text-xs text-neutral-400 mt-0.5">
              Valores calculados com a última coleta CoinGecko ({latestCoinGeckoDate ? `[${latestCoinGeckoDate}]` : "[data/hora desconhecida]"}) e câmbio de referência fixo.
            </p>
          </div>
          <Link to="/relatorios">
            <Button variant="outline" size="sm" className="border-neutral-700 text-xs">
              Gerenciar Carteira
            </Button>
          </Link>
        </div>

        {!hasPortfolio ? (
          <div className="py-8 text-center text-xs text-neutral-500">
            Nenhuma moeda registrada na carteira até o momento.<br />
            Clique em <Link to="/ativos" className="text-emerald-400 underline font-semibold">Radar & Recomendações</Link> para abrir qualquer dossiê e registrar suas compras.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono text-neutral-300">
              <thead className="border-b border-neutral-800 text-[10px] uppercase text-neutral-500">
                <tr>
                  <th className="py-2.5 px-3">Ativo</th>
                  <th className="py-2.5 px-3">Quantidade</th>
                  <th className="py-2.5 px-3">Preço Médio</th>
                  <th className="py-2.5 px-3">Preço Atual</th>
                  <th className="py-2.5 px-3">Posição Atual</th>
                  <th className="py-2.5 px-3 text-right">Retorno (P&L)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800/60">
                {portfolioSummary.items.map((row) => (
                  <tr key={row.id} className="hover:bg-neutral-800/30 transition">
                    <td className="py-3 px-3">
                      <div className="flex items-center gap-1.5 font-bold text-white">
                        <span>{row.name}</span>
                        <a
                          href={getCoinGeckoUrl(null, row.name, row.symbol)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-neutral-500 hover:text-emerald-400 transition"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <span className="text-[10px] text-neutral-400">{row.symbol}</span>
                    </td>
                    <td className="py-3 px-3 text-white font-semibold">
                      {hideValues ? "•••" : `${row.amount} ${row.symbol}`}
                    </td>
                    <td className="py-3 px-3 text-neutral-400">
                      {hideValues ? "•••" : fmtUsd(row.normalizedBuyPrice)}
                    </td>
                    <td className="py-3 px-3 text-white font-semibold">
                      <div className="flex items-center gap-1.5">
                        <span>{fmtUsd(row.currentPrice)}</span>
                        {row.isFallbackPrice && (
                          <span className="rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 px-1 py-0.2 text-[9px] font-bold">
                            OFFLINE / ESTIMADO
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-3 text-emerald-400 font-bold">
                      {hideValues ? "••••••••" : fmtUsd(row.currentValue)}
                    </td>
                    <td className="py-3 px-3 text-right">
                      <span
                        className={`font-bold ${
                          row.pnlUsd >= 0 ? "text-emerald-400" : "text-red-400"
                        }`}
                      >
                        {hideValues
                          ? "••••"
                          : `${row.pnlUsd >= 0 ? "+" : ""}${fmtUsd(row.pnlUsd)} (${fmtPct(row.pnlPct)})`}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
