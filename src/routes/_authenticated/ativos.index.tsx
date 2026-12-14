import { InvestmentDisclaimerBanner } from "@/components/InvestmentDisclaimerBanner";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  Radar,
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
  Coins,
  Shield,
  Zap,
  Flame,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { calculateAssetScore, AssetScoreBreakdown } from "@/lib/scoring";
import { formatObservedAt } from "@/lib/date-freshness";
import { getUsdRateInfo } from "@/lib/data";
import { fmtUsd, fmtPct, getUserCurrency, USD_TO_BRL_RATE, getUsdToBrlRate, getCoinGeckoUrl, saveStoredPortfolio } from "@/lib/data";
import { Button } from "@/components/ui/button";
import { HelpTooltip } from "@/components/HelpTooltip";
import { useLiveCryptoPrices, livePricesToObservations } from "@/lib/live-prices";

export const Route = createFileRoute("/_authenticated/ativos/")({
  head: () => ({ meta: [{ title: "Mercado Cripto - Longevitys" }] }),
  component: RadarRecomendacoesPage,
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
  genesis_date: string | null;
  has_whitepaper: boolean;
  github_stars: number | null;
  github_forks: number | null;
  github_last_pushed: string | null;
  defi_tvl_usd: number | null;
  quality_issues_count: number;
  score: AssetScoreBreakdown;
}

function RadarRecomendacoesPage() {
  const [filterSignal, setFilterSignal] = useState<string>("all");
  const [filterNetwork, setFilterNetwork] = useState<string>("all");
  const [minScore, setMinScore] = useState<number>(0);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [selectedAsset, setSelectedAsset] = useState<ScoredAsset | null>(null);

  // Estados do Simulador Barbell 70/20/10
  const [investCapital, setInvestCapital] = useState<string>("100");
  const [basketSuccess, setBasketSuccess] = useState<boolean>(false);

  // Estados do formulário de aporte individual na carteira (com suporte a Real R$ e Dólar $)
  const [dossierCurrency, setDossierCurrency] = useState<"BRL" | "USD">("BRL");
  const [buyAmount, setBuyAmount] = useState<string>("");
  const [buyPrice, setBuyPrice] = useState<string>("");
  const [saveSuccess, setSaveSuccess] = useState<boolean>(false);

  // ── PREÇOS AO VIVO DA COINGECKO (direto do browser, sem sync manual) ──────
  const { data: liveMap, isFetching: isLiveFetching, dataUpdatedAt: liveUpdatedAt } = useLiveCryptoPrices();

  const { data: rawData, isLoading } = useQuery({
    queryKey: ["radar_assets_page_v4"],
    queryFn: async () => {
      const [assetsRes, profilesRes, reposRes, linksRes, issuesRes] = await Promise.all([
        supabase.from("assets").select("id, name, symbol, slug, networks(name)").order("symbol"),
        supabase.from("project_profiles").select("asset_id, genesis_date, whitepaper_url, maturity_status"),
        supabase.from("development_repositories").select("asset_id, stars_count, forks_count, last_pushed_at"),
        supabase.from("protocol_asset_links").select("asset_id, protocol_id, protocols(tvl_usd)"),
        supabase.from("data_quality_issues").select("entity_id, resolution_status"),
      ]);

      return {
        assets: assetsRes.data || [],
        profiles: profilesRes.data || [],
        repos: reposRes.data || [],
        links: linksRes.data || [],
        issues: issuesRes.data || [],
      };
    },
  });

  const scoredAssets: ScoredAsset[] = useMemo(() => {
    if (!rawData) return [];

    // Mapeia preços ao vivo (CoinGecko direto) por asset_id do Supabase
    const liveObs = liveMap
      ? livePricesToObservations(liveMap, rawData.assets)
      : new Map<string, any>();

    const obsMap = new Map<string, any>();
    // Usa preços ao vivo como fonte principal; banco do Supabase como fallback
    for (const asset of rawData.assets) {
      const live = liveObs.get(asset.id);
      if (live) {
        obsMap.set(asset.id, live);
      }
    }

    const profilesMap = new Map<string, any>();
    (rawData.profiles ?? []).forEach((p) => {
      if (p.asset_id) profilesMap.set(p.asset_id, p);
    });

    const reposMap = new Map<string, any>();
    (rawData.repos ?? []).forEach((r) => {
      if (r.asset_id) reposMap.set(r.asset_id, r);
    });

    const tvlMap = new Map<string, number>();
    (rawData.links ?? []).forEach((l: any) => {
      if (l.asset_id && l.protocols?.tvl_usd) {
        tvlMap.set(l.asset_id, (tvlMap.get(l.asset_id) || 0) + Number(l.protocols.tvl_usd));
      }
    });

    const issuesMap = new Map<string, number>();
    (rawData.issues ?? []).forEach((i: any) => {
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

        slug: a.slug || null,
        network_name: a.networks?.name || "Nativa",
        price_usd: obs ? Number(obs.price_usd) : null,
        market_cap: obs ? Number(obs.market_cap) : null,
        volume_24h: obs ? Number(obs.volume_24h) : null,
        price_change_24h: obs ? Number(obs.price_change_24h) : null,
        observed_at: obs?.observed_at || null,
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
  }, [rawData, liveMap]);

  // Estratégia Barbell 70 / 20 / 10 com Top 3 de cada perfil
  const barbellAllocation = useMemo(() => {
    const total = parseFloat(investCapital) || 0;

    // 1. Conservador (70% do capital)
    const btc = scoredAssets.find((a) => a.symbol === "BTC");
    const eth = scoredAssets.find((a) => a.symbol === "ETH");
    const sol = scoredAssets.find((a) => a.symbol === "SOL");

    // 2. Moderado (20% do capital)
    const avax = scoredAssets.find((a) => a.symbol === "AVAX");
    const link = scoredAssets.find((a) => a.symbol === "LINK");
    const ada = scoredAssets.find((a) => a.symbol === "ADA");

    // 3. Alto Risco / Assimetria (10% do capital)
    const aave = scoredAssets.find((a) => a.symbol === "AAVE");
    const sui = scoredAssets.find((a) => a.symbol === "SUI");
    const uni = scoredAssets.find((a) => a.symbol === "UNI");

    const conservadorBudget = total * 0.7;
    const moderadoBudget = total * 0.2;
    const altoRiscoBudget = total * 0.1;

    return {
      total,
      conservador: {
        sharePct: 70,
        budget: conservadorBudget,
        items: [
          { asset: btc, sharePctOfPillar: 60, val: conservadorBudget * 0.6 },
          { asset: eth, sharePctOfPillar: 30, val: conservadorBudget * 0.3 },
          { asset: sol, sharePctOfPillar: 10, val: conservadorBudget * 0.1 },
        ].filter((i) => Boolean(i.asset)),
      },
      moderado: {
        sharePct: 20,
        budget: moderadoBudget,
        items: [
          { asset: avax, sharePctOfPillar: 40, val: moderadoBudget * 0.4 },
          { asset: link, sharePctOfPillar: 35, val: moderadoBudget * 0.35 },
          { asset: ada, sharePctOfPillar: 25, val: moderadoBudget * 0.25 },
        ].filter((i) => Boolean(i.asset)),
      },
      altoRisco: {
        sharePct: 10,
        budget: altoRiscoBudget,
        items: [
          { asset: aave, sharePctOfPillar: 45, val: altoRiscoBudget * 0.45 },
          { asset: sui, sharePctOfPillar: 35, val: altoRiscoBudget * 0.35 },
          { asset: uni, sharePctOfPillar: 20, val: altoRiscoBudget * 0.2 },
        ].filter((i) => Boolean(i.asset)),
      },
    };
  }, [scoredAssets, investCapital]);

  const handleApplyBarbellToPortfolio = () => {
    if (barbellAllocation.total <= 0) {
      alert("Informe um valor válido para simulação.");
      return;
    }
    try {
      const STORAGE_KEY = "crypto_radar_portfolio_v1";
      const raw = localStorage.getItem(STORAGE_KEY);
      const currentList = raw ? JSON.parse(raw) : [];

      const allBaskets = [
        ...barbellAllocation.conservador.items,
        ...barbellAllocation.moderado.items,
        ...barbellAllocation.altoRisco.items,
      ];

      allBaskets.forEach(({ asset, val }) => {
        if (!asset || val <= 0) return;
        const price = asset.price_usd || 1;
        const coins = val / price;

        currentList.push({
          id: crypto.randomUUID(),
          assetId: asset.id,
          name: asset.name,
          symbol: asset.symbol,
          amount: parseFloat(coins.toFixed(6)),
          buyPriceUsd: price,
          boughtAt: new Date().toISOString(),
        });
      });

      saveStoredPortfolio(currentList);
      setBasketSuccess(true);
      setTimeout(() => setBasketSuccess(false), 3500);
    } catch (e) {
      console.error(e);
    }
  };

  const availableNetworks = useMemo(() => {
    const set = new Set<string>();
    scoredAssets.forEach((a) => {
      if (a.network_name) set.add(a.network_name);
    });
    return Array.from(set).sort();
  }, [scoredAssets]);

  const filteredAssets = scoredAssets.filter((a) => {
    if (a.score.totalScore < minScore) return false;
    if (filterSignal !== "all" && a.score.signal !== filterSignal) return false;
    if (filterNetwork !== "all" && a.network_name !== filterNetwork) return false;
    if (searchTerm) {
      const q = searchTerm.toLowerCase();
      return a.name.toLowerCase().includes(q) || a.symbol.toLowerCase().includes(q);
    }
    return true;
  });

  const handleOpenAsset = (asset: ScoredAsset) => {
    setSelectedAsset(asset);
    const cur = getUserCurrency();
    setDossierCurrency(cur);
    setBuyAmount("");
    if (asset.price_usd) {
      setBuyPrice(cur === "BRL" ? (asset.price_usd * getUsdToBrlRate()).toFixed(2) : String(asset.price_usd));
    } else {
      setBuyPrice("");
    }
    setSaveSuccess(false);
  };

  const handleToggleDossierCurrency = (newC: "BRL" | "USD") => {
    if (newC === dossierCurrency) return;
    const p = parseFloat(buyPrice);
    if (!isNaN(p) && p > 0) {
      if (newC === "BRL") {
        setBuyPrice((p * getUsdToBrlRate()).toFixed(2));
      } else {
        setBuyPrice((p / getUsdToBrlRate()).toFixed(2));
      }
    }
    setDossierCurrency(newC);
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

      const newId = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'pos_' + Date.now();

      currentList.push({
        id: newId,
        assetId: selectedAsset.id,
        name: selectedAsset.name,
        symbol: selectedAsset.symbol,
        amount: amountNum,
        buyPriceUsd: priceNum,
        buyCurrency: dossierCurrency,
        marketCategory: "CRIPTO",
        boughtAt: new Date().toISOString(),
      });

      saveStoredPortfolio(currentList);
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
      <InvestmentDisclaimerBanner />
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Radar className="h-6 w-6 text-emerald-400" />
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Mercado Cripto — Top Recomendações do Dia
            </h1>
          </div>
          <p className="text-sm text-neutral-400 mt-1">
            Vitrine dos melhores ativos por Score de Longevidade · Ranking quantitativo de 0 a 100.
          </p>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-emerald-400 font-mono bg-emerald-950/30 border border-emerald-500/20 rounded-lg px-3 py-1.5">
          <RefreshCw className={`h-3 w-3 ${isLiveFetching ? "animate-spin" : ""}`} />
          {liveUpdatedAt
            ? `Atualizado ${new Date(liveUpdatedAt).toLocaleTimeString("pt-BR")}`
            : "Carregando preços..."}
          <span className="text-neutral-500 ml-1">· CoinGecko ao vivo</span>
        </div>
      </header>

      {/* ================================================================
          VITRINE TOP 3 CRIPTOMOEDAS DO DIA — LONGEVITYS
          Seleção automática pelos maiores Scores de Longevidade
          ================================================================ */}
      {scoredAssets.length > 0 && (() => {
        const brl = getUsdToBrlRate();
        // Top 3: maior score, com preço disponível e sem problemas de qualidade
        const top3 = scoredAssets
          .filter((a) => a.price_usd && a.price_usd > 0 && a.quality_issues_count === 0)
          .slice(0, 3);

        const motivos: Record<string, string> = {
          BTC: "Reserva de valor digital com maior capitalização do mundo e adoção institucional comprovada.",
          ETH: "Maior ecossistema de contratos inteligentes, staking ativo e infraestrutura de liquidez global.",
          SOL: "Alta velocidade de transações, ecossistema DeFi em expansão e comunidade de desenvolvedores robusta.",
          BNB: "Token nativo do maior exchange do mundo com utilidade real e queima deflacionária constante.",
          AVAX: "Líder em subnets com finalidade rápida, forte adoção institucional e TVL crescente.",
          LINK: "Protocolo de oráculos indispensável para o ecossistema DeFi com parceiros estratégicos globais.",
          ADA: "Projeto acadêmico de longa data com governança on-chain sólida e expansão em mercados emergentes.",
          DOT: "Arquitetura multichain pioneira que conecta diferentes blockchains com segurança compartilhada.",
          NEAR: "Blockchain escalável com sharding dinâmico e foco em experiência do usuário.",
        };

        const cores = [
          { borda: "border-yellow-500/40", bg: "from-yellow-950/20", texto: "text-yellow-400", badge: "bg-yellow-500/20 border-yellow-500/40 text-yellow-300" },
          { borda: "border-blue-500/40",   bg: "from-blue-950/20",   texto: "text-blue-400",   badge: "bg-blue-500/20 border-blue-500/40 text-blue-300" },
          { borda: "border-purple-500/40", bg: "from-purple-950/20", texto: "text-purple-400", badge: "bg-purple-500/20 border-purple-500/40 text-purple-300" },
        ];

        return (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-yellow-400" />
              <h2 className="text-base font-bold text-white">🏆 Top 3 Criptomoedas do Dia</h2>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-300">
                LONGEVITYS SCORE
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {top3.map((a, idx) => {
                const cor = cores[idx];
                if (!cor) return null;
                const priceBrl = (a.price_usd || 0) * brl;
                const motivo = motivos[a.symbol] || `Score de longevidade ${a.score.totalScore}/100 — fundamentos sólidos e liquidez comprovada.`;
                return (
                  <div
                    key={a.id}
                    className={`rounded-2xl border ${cor.borda} bg-gradient-to-b ${cor.bg} via-neutral-900/60 to-neutral-900/40 p-5 flex flex-col gap-3 cursor-pointer hover:scale-[1.01] transition-transform`}
                    onClick={() => handleOpenAsset(a)}
                  >
                    {/* Posição + ticker */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className={`text-xl font-black font-mono ${cor.texto}`}>#{idx + 1}</span>
                        <div>
                          <div className={`font-bold text-sm font-mono ${cor.texto}`}>{a.symbol}</div>
                          <div className="text-[11px] text-neutral-400 truncate max-w-[130px]">{a.name}</div>
                        </div>
                      </div>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${cor.badge}`}>
                        Score {a.score.totalScore}
                      </span>
                    </div>

                    {/* Cotação dupla */}
                    <div className="rounded-xl bg-neutral-900/70 border border-neutral-800 px-3 py-2">
                      <div className="text-[10px] text-neutral-500 uppercase font-mono mb-0.5">Cotação atual</div>
                      <div className="font-bold text-white text-sm font-mono">
                        R$ {priceBrl.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="text-xs text-neutral-400 font-mono">
                        $ {(a.price_usd || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        {a.price_change_24h != null && (
                          <span className={`ml-2 font-bold ${a.price_change_24h >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                            {a.price_change_24h >= 0 ? "+" : ""}{a.price_change_24h.toFixed(2)}%
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Motivo em linguagem simples */}
                    <p className="text-[11px] text-neutral-300 leading-relaxed">{motivo}</p>

                    {/* Botão Adicionar */}
                    <Button
                      size="sm"
                      className={`w-full text-xs font-bold gap-1.5 ${
                        idx === 0 ? "bg-yellow-600 hover:bg-yellow-500 text-black" :
                        idx === 1 ? "bg-blue-600 hover:bg-blue-500 text-white" :
                                    "bg-purple-600 hover:bg-purple-500 text-white"
                      }`}
                      onClick={(e) => { e.stopPropagation(); handleOpenAsset(a); }}
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      Adicionar à Carteira
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {/* SIMULADOR DE ALOCAÇÃO 70 / 20 / 10 COM TOP 3 EM CADA PERFIL */}
      <div className="rounded-2xl border border-emerald-500/30 bg-gradient-to-br from-emerald-950/20 via-neutral-900/60 to-neutral-900/40 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-neutral-800 pb-4">
          <div className="flex items-center gap-2.5">
            <Coins className="h-6 w-6 text-emerald-400" />
            <div>
              <h2 className="text-base font-bold text-white flex items-center">
                Simulador de Alocação Diversificada (Estratégia 70 / 20 / 10)
                <HelpTooltip text="Divide seu capital em 3 pilares matemáticos: 70% em moedas consolidadas seguras, 20% em líderes moderadas e 10% em alta assimetria explosiva. Seleciona o Top 3 de cada uma!" />
              </h2>
              <p className="text-xs text-neutral-400">
                Diversificação profissional automática para proteger o patrimônio e acelerar lucros.
              </p>
            </div>
          </div>

          {/* Campo de Entrada de Capital */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-neutral-400 whitespace-nowrap font-medium">Meu Aporte:</span>
            <div className="relative">
              <span className="absolute left-2.5 top-1.5 text-xs text-neutral-500 font-bold">$ / R$</span>
              <input
                type="number"
                min="10"
                step="10"
                value={investCapital}
                onChange={(e) => setInvestCapital(e.target.value)}
                className="w-28 rounded-lg border border-neutral-700 bg-neutral-800 pl-10 pr-2.5 py-1.5 text-sm font-bold text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>
        </div>

        {/* AS 3 COLUNAS DOS PERFIS (70% | 20% | 10%) */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {/* 1. COLUNA CONSERVADOR (70%) */}
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-emerald-500/20 pb-2">
              <div className="flex items-center gap-1.5 text-emerald-400 font-bold text-xs uppercase tracking-wider">
                <Shield className="h-4 w-4" />
                <span>70% Conservador</span>
              </div>
              <strong className="text-white font-mono text-sm">
                {fmtUsd(barbellAllocation.conservador.budget)}
              </strong>
            </div>
            <p className="text-[11px] text-neutral-400">
              Top 3 gigantes institucionais para segurança e reserva de valor.
            </p>

            <div className="space-y-2">
              {barbellAllocation.conservador.items.map(({ asset, val, sharePctOfPillar }) => {
                if (!asset) return null;
                const coins = val / (asset.price_usd || 1);
                return (
                  <div key={asset.id} className="rounded-lg border border-neutral-800 bg-neutral-900/80 p-2.5 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-white text-xs flex items-center gap-1.5">
                        {asset.symbol}
                        <span className="text-[10px] text-neutral-500 font-normal">({sharePctOfPillar}%)</span>
                      </div>
                      <div className="text-[10px] text-neutral-400 truncate max-w-[120px]">{asset.name}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-emerald-400 text-xs font-mono">{fmtUsd(val)}</div>
                      <div className="text-[10px] text-neutral-500 font-mono">≈ {coins < 0.01 ? coins.toFixed(6) : coins.toFixed(4)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 2. COLUNA MODERADO (20%) */}
          <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-blue-500/20 pb-2">
              <div className="flex items-center gap-1.5 text-blue-400 font-bold text-xs uppercase tracking-wider">
                <Zap className="h-4 w-4" />
                <span>20% Moderado</span>
              </div>
              <strong className="text-white font-mono text-sm">
                {fmtUsd(barbellAllocation.moderado.budget)}
              </strong>
            </div>
            <p className="text-[11px] text-neutral-400">
              Top 3 líderes de infraestrutura e contratos inteligentes.
            </p>

            <div className="space-y-2">
              {barbellAllocation.moderado.items.map(({ asset, val, sharePctOfPillar }) => {
                if (!asset) return null;
                const coins = val / (asset.price_usd || 1);
                return (
                  <div key={asset.id} className="rounded-lg border border-neutral-800 bg-neutral-900/80 p-2.5 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-white text-xs flex items-center gap-1.5">
                        {asset.symbol}
                        <span className="text-[10px] text-neutral-500 font-normal">({sharePctOfPillar}%)</span>
                      </div>
                      <div className="text-[10px] text-neutral-400 truncate max-w-[120px]">{asset.name}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-blue-400 text-xs font-mono">{fmtUsd(val)}</div>
                      <div className="text-[10px] text-neutral-500 font-mono">≈ {coins < 0.01 ? coins.toFixed(6) : coins.toFixed(4)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* 3. COLUNA ALTO RISCO (10%) */}
          <div className="rounded-xl border border-purple-500/30 bg-purple-500/5 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-purple-500/20 pb-2">
              <div className="flex items-center gap-1.5 text-purple-400 font-bold text-xs uppercase tracking-wider">
                <Flame className="h-4 w-4" />
                <span>10% Alto Risco</span>
              </div>
              <strong className="text-white font-mono text-sm">
                {fmtUsd(barbellAllocation.altoRisco.budget)}
              </strong>
            </div>
            <p className="text-[11px] text-neutral-400">
              Top 3 DeFi com forte assimetria para buscar multiplicação alta.
            </p>

            <div className="space-y-2">
              {barbellAllocation.altoRisco.items.map(({ asset, val, sharePctOfPillar }) => {
                if (!asset) return null;
                const coins = val / (asset.price_usd || 1);
                return (
                  <div key={asset.id} className="rounded-lg border border-neutral-800 bg-neutral-900/80 p-2.5 flex items-center justify-between">
                    <div>
                      <div className="font-bold text-white text-xs flex items-center gap-1.5">
                        {asset.symbol}
                        <span className="text-[10px] text-neutral-500 font-normal">({sharePctOfPillar}%)</span>
                      </div>
                      <div className="text-[10px] text-neutral-400 truncate max-w-[120px]">{asset.name}</div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-purple-400 text-xs font-mono">{fmtUsd(val)}</div>
                      <div className="text-[10px] text-neutral-500 font-mono">≈ {coins < 0.01 ? coins.toFixed(6) : coins.toFixed(4)}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* BOTÃO ÚNICO DE LANÇAR CARTEIRA COMPLETA */}
        <div className="pt-3 border-t border-neutral-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {basketSuccess ? (
            <span className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4" /> Todos os 9 ativos distribuídos e salvos na sua Carteira!
            </span>
          ) : (
            <span className="text-xs text-neutral-400">
              Deseja aplicar essa distribuição na prática? Lance todas as frações na sua carteira com 1 clique.
            </span>
          )}

          <Button
            onClick={handleApplyBarbellToPortfolio}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs gap-1.5 px-5 py-2.5"
          >
            <PlusCircle className="h-4 w-4" />
            Lançar Carteira 70/20/10 na Minha Carteira
          </Button>
        </div>
      </div>

      {/* Cards de Filtro por Sinal */}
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
            🟢 Qualidade muito alta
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
            🔵 Qualidade alta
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
            🟡 Qualidade moderada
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

      {/* Controles de Filtros */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-neutral-500" />
            <input
              type="text"
              placeholder="Buscar por nome ou símbolo..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="rounded-lg border border-neutral-700 bg-neutral-800 pl-8 pr-3 py-1.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 w-56"
            />
          </div>

          <select
            value={filterNetwork}
            onChange={(e) => setFilterNetwork(e.target.value)}
            className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
          >
            <option value="all">Todas as Redes</option>
            {availableNetworks.map((net) => (
              <option key={net} value={net}>
                {net}
              </option>
            ))}
          </select>

          <select
            value={filterSignal}
            onChange={(e) => setFilterSignal(e.target.value)}
            className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
          >
            <option value="all">Todos os Sinais ({scoredAssets.length})</option>
            <option value="FORTE COMPRA">🟢 Qualidade muito alta ({strongBuyCount})</option>
            <option value="COMPRA MODERADA">🔵 Qualidade alta ({buyCount})</option>
            <option value="NEUTRO">🟡 Qualidade moderada ({neutralCount})</option>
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

      {/* Tabela do Radar */}
      <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-neutral-300">
            <thead className="border-b border-neutral-800 bg-neutral-950/50 text-xs uppercase text-neutral-400">
              <tr>
                <th className="px-4 py-3">Ranking & Ativo</th>
                <th className="px-4 py-3 text-center">Score</th>
                <th className="px-4 py-3">Recomendação</th>
                <th className="px-4 py-3">Preço / 24h</th>
                <th className="px-4 py-3">Cap. Mercado</th>
                <th className="px-4 py-3">Rede</th>
                <th className="px-4 py-3 text-right">Dossiê</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-neutral-500">
                    Sincronizando dados dos 4 pilares analíticos...
                  </td>
                </tr>
              ) : filteredAssets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-neutral-500">
                    Nenhum ativo correspondeu aos filtros selecionados.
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
                            <div className="text-xs text-neutral-400 font-mono">{asset.symbol}</div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-3 text-center">
                        <span
                          className={`font-mono text-sm font-black ${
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
                          <span className="text-[10px] text-neutral-500 font-normal">/100</span>
                        </span>
                      </td>

                      <td className="px-4 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                            s.signal === "FORTE COMPRA"
                              ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                              : s.signal === "COMPRA MODERADA"
                              ? "bg-blue-500/20 text-blue-400 border border-blue-500/30"
                              : s.signal === "NEUTRO"
                              ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                              : "bg-red-500/20 text-red-400 border border-red-500/30"
                          }`}
                        >
                          {s.signal === "FORTE COMPRA" ? "Qualidade muito alta" : s.signal === "COMPRA MODERADA" ? "Qualidade alta" : s.signal === "NEUTRO" ? "Qualidade moderada" : "Alto risco"}
                        </span>
                      </td>

                      <td className="px-4 py-3 font-mono text-xs">
                        <div className="flex items-center gap-1.5 text-white">
                          <span>{fmtUsd(asset.price_usd)}</span>
                          <a
                            href={getCoinGeckoUrl(asset.slug, asset.name, asset.symbol)}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-neutral-500 hover:text-emerald-400 transition"
                            title="Ver preço oficial no CoinGecko"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span
                            className={`text-[11px] ${
                              (asset.price_change_24h ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"
                            }`}
                          >
                            {fmtPct(asset.price_change_24h)}
                          </span>
                          {(() => {
                            const f = formatObservedAt(asset.observed_at);
                            return (
                              <span className={`text-[9px] font-mono px-1 py-0.2 rounded ${
                                f.isAmber ? "text-amber-300 bg-amber-500/15 border border-amber-500/30 font-semibold" : "text-neutral-500"
                              }`}>
                                {f.text}
                              </span>
                            );
                          })()}
                        </div>
                      </td>

                      <td className="px-4 py-3 font-mono text-xs text-neutral-300">
                        {fmtUsd(asset.market_cap, true)}
                      </td>

                      <td className="px-4 py-3 text-xs text-neutral-400">
                        {asset.network_name}
                      </td>

                      <td className="px-4 py-3 text-right">
                        <span className="inline-flex items-center gap-1 text-xs text-neutral-400 group-hover:text-emerald-400 transition">
                          Dossiê <ChevronRight className="h-4 w-4" />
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

      {/* MODAL / GAVETA DO RELATÓRIO EXECUTIVO + REGISTRO NA CARTEIRA */}
      {selectedAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="relative w-full max-w-3xl rounded-2xl border border-neutral-800 bg-neutral-900 p-6 sm:p-8 shadow-2xl text-white space-y-6 max-h-[90vh] overflow-y-auto">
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
                  <h2 className="text-2xl font-black text-white">{selectedAsset.name}</h2>
                  <span className="font-mono text-xs px-2.5 py-1 rounded bg-neutral-800 text-neutral-300">
                    {selectedAsset.symbol}
                  </span>
                  <span className="text-xs text-neutral-400">{selectedAsset.network_name}</span>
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
                  <div className="text-[9px] text-neutral-400 font-mono mt-0.5">
                     Preco ao vivo - CoinGecko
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
                  {selectedAsset.score.signal === "FORTE COMPRA" ? "Qualidade muito alta" : selectedAsset.score.signal === "COMPRA MODERADA" ? "Qualidade alta" : selectedAsset.score.signal === "NEUTRO" ? "Qualidade moderada" : "Alto risco"}
                </div>
              </div>
            </div>

            {/* Barra de Transparência de Preço & Links Oficiais */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-neutral-800 bg-neutral-950/70 p-3.5 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="inline-block h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-neutral-300 font-semibold">Preço de Mercado:</span>
                  <span className="font-mono text-sm font-bold text-white">
                    {fmtUsd(selectedAsset.price_usd)}
                  </span>
                  <span className="text-[11px] text-neutral-400">
                    (Câmbio USD/BRL: R$ {getUsdToBrlRate().toFixed(2)}) {(() => {
                      const uInfo = getUsdRateInfo();
                      if (uInfo.isFallback) {
                        return (
                          <span className="ml-1 inline-block rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 px-1 py-0.2 text-[9px] font-bold">
                            OFFLINE / ESTIMADO
                          </span>
                        );
                      }
                      return null;
                    })()}
                  </span>
                </div>
                <div className="text-[11px] text-neutral-400">
                  Fornecedor oficial das cotações: <strong className="text-neutral-200">CoinGecko Global</strong>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={getCoinGeckoUrl(selectedAsset.slug, selectedAsset.name, selectedAsset.symbol)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 px-3 py-1.5 text-xs font-semibold text-emerald-300 transition"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Conferir no CoinGecko
                </a>
                <a
                  href={`https://www.binance.com/pt-BR/trade/${selectedAsset.symbol}_USDT`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 px-3 py-1.5 text-xs font-semibold text-amber-300 transition"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Ver na Binance
                </a>
              </div>
            </div>

            {/* Aporte na Carteira */}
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

              <div className="flex items-center justify-between pb-1">
                <span className="text-[11px] font-semibold text-neutral-300">Moeda da Compra:</span>
                <div className="flex items-center rounded-lg border border-neutral-700 bg-neutral-800 p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => handleToggleDossierCurrency("BRL")}
                    className={dossierCurrency === "BRL" ? "rounded px-2.5 py-0.5 font-semibold transition bg-emerald-600 text-white" : "rounded px-2.5 py-0.5 font-semibold transition text-neutral-400 hover:text-white"}
                  >
                    Real R$
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleDossierCurrency("USD")}
                    className={dossierCurrency === "USD" ? "rounded px-2.5 py-0.5 font-semibold transition bg-primary text-white" : "rounded px-2.5 py-0.5 font-semibold transition text-neutral-400 hover:text-white"}
                  >
                    Dólar $
                  </button>
                </div>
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
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                  />
                </div>

                <div>
                  <label className="text-[11px] text-neutral-400 block mb-1">
                    Preço pago por moeda ({dossierCurrency === "BRL" ? "Real R$" : "Dólar $"}):
                  </label>
                  <input
                    type="number"
                    step="any"
                    placeholder={dossierCurrency === "BRL" ? "Ex: 540000.00" : "Ex: 95000"}
                    value={buyPrice}
                    onChange={(e) => setBuyPrice(e.target.value)}
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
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

              {buyAmount && buyPrice && (
                <div className="flex items-center justify-between text-xs rounded-lg bg-neutral-950/60 px-3 py-1.5 text-neutral-300 border border-neutral-800 font-mono">
                  <span>Total desembolsado:</span>
                  <strong className="text-emerald-400 font-bold">
                    {dossierCurrency === "BRL" ? "R$ " : "$ "}
                    {(parseFloat(buyAmount || "0") * parseFloat(buyPrice || "0")).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </strong>
                </div>
              )}
            </div>

            {/* Métricas dos 4 Pilares */}
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-400 mb-3">
                Desempenho nos 4 Pilares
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
                </div>

                <div className="rounded-xl border border-neutral-800 p-3 bg-neutral-950/30">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-neutral-400">Maturidade</span>
                    <ShieldCheck className="h-3.5 w-3.5 text-blue-400" />
                  </div>
                  <div className="text-lg font-bold text-white mt-1">
                    {selectedAsset.score.fundamentalScore} <span className="text-[10px] text-neutral-500">/ 25</span>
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
                </div>

                <div className="rounded-xl border border-neutral-800 p-3 bg-neutral-950/30">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-neutral-400">DeFi</span>
                    <Layers className="h-3.5 w-3.5 text-amber-400" />
                  </div>
                  <div className="text-lg font-bold text-white mt-1">
                    {selectedAsset.score.defiScore} <span className="text-[10px] text-neutral-500">/ 20</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Parecer do Algoritmo */}
            <div className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-5 space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-400">
                Tese & Justificativas
              </h4>
              <div className="space-y-1.5">
                {selectedAsset.score.rationale.map((r, i) => (
                  <div key={i} className="flex items-start gap-2 text-xs text-neutral-300">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 mt-0.5 shrink-0" />
                    <span>{r}</span>
                  </div>
                ))}
              </div>
            </div>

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
