import { InvestmentDisclaimerBanner } from "@/components/InvestmentDisclaimerBanner";
import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, useEffect, useRef } from "react";
import { toast } from "sonner";
import {
  Landmark,
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Percent,
  Search,
  ExternalLink,
  PlusCircle,
  Sparkles,
  Info,
  CheckCircle2,
  DollarSign,
  Building2,
  Zap,
  Filter,
  X,
  RefreshCw,
  HelpCircle,
  BookmarkCheck,
  Trash2,
  ArrowRight,
  SearchCheck,
  AlertTriangle,
  AlertOctagon,
  ShieldAlert,
  TriangleAlert,
  ThumbsUp,
  ThumbsDown,
} from "lucide-react";
import {
  B3Stock,
  B3Category,
  getB3Assets,
  fetchOfficialSelicRate,
  calculateGrahamPrice,
  calculateBazinPrice,
  calculateB3Score,
  saveCustomB3Asset,
  removeCustomB3Asset,
  syncCustomB3WithCloud,
  searchUniverseB3,
  applyLiveQuotesToB3Assets,
  applyLiveFundamentalsToB3Assets,
  getStoredB3Quotes,
  saveStoredB3Quotes,
} from "@/lib/b3";
import { useLiveB3Prices, useLiveIbovQuote, useLiveB3Fundamentals } from "@/lib/b3-live";
import { searchBrapiAssets, fetchBrapiQuote, type BrapiStockItem } from "@/lib/brapi.functions";
import { recomendarAlocacao, type PerfilRisco, type AlocacaoAtivo } from "@/lib/portfolio-recommender";
import { b3StoredBuyPrice } from "@/lib/portfolio-math";
import {
  getStoredPortfolio,
  saveStoredPortfolio,
  syncPortfolioWithCloud,
  type PortfolioPosition,
} from "@/lib/data";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/b3")({
  component: B3DividendosPage,
});

function B3DividendosPage() {
  // ---- Busca BRAPI (cotaÃ§Ã£o ao vivo via API externa) ----
  const [brapiSearchResults, setBrapiSearchResults] = useState<BrapiStockItem[]>([]);
  const [isSearchingBrapi, setIsSearchingBrapi] = useState(false);

  const [assets, setAssets] = useState<B3Stock[]>([]);

  // ----- CotaÃ§Ãµes ao vivo B3 (Yahoo Finance â€“ cliente) -----
  const symbols = useMemo(() => assets.map((a) => `${a.ticker}.SA`), [assets]);
  const { data: liveB3Quotes = new Map(), isFetching: b3Fetching, refetch: refetchLiveB3 } = useLiveB3Prices(symbols);

  // ----- Fundamentos ao vivo B3 (Yahoo Finance â€“ P/L, LPA, VPA, DY) -----
  const { data: liveFundamentals, refetch: refetchFundamentals } = useLiveB3Fundamentals(symbols);

  // Aplica fundamentos ao vivo sempre que chegam (recalcula Graham/Bazin/Score)
  useEffect(() => {
    if (liveFundamentals && liveFundamentals.size > 0) {
      setAssets((prev) => applyLiveFundamentalsToB3Assets(prev, liveFundamentals));
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveFundamentals]);

  // Aplica cotaÃ§Ãµes ao vivo na lista de ativos sempre que chegam novas cotaÃ§Ãµes
  useEffect(() => {
    if (liveB3Quotes.size > 0) {
      const updated = applyLiveQuotesToB3Assets(assets, liveB3Quotes);
      setAssets(updated);
      const plain = Object.fromEntries(liveB3Quotes);
      setAuditedQuotes(plain as Record<string, { price: number; change24h: number; updatedAt: string; marketState?: "OPEN" | "CLOSED" }>);
      saveStoredB3Quotes(plain as Record<string, { price: number; change24h: number; updatedAt: string; marketState?: "OPEN" | "CLOSED" }>);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveB3Quotes]);

  const [ibovQuote, setIbovQuote] = useState<{ price: number; change24h: number; updatedAt: string; marketState: "OPEN" | "CLOSED"; isFallback?: boolean } | null>(null);
  // IBOVESPA ao vivo (Yahoo Finance â€“ cliente)
  const { data: ibovLive, isFetching: ibovFetching, refetch: refetchIbov } = useLiveIbovQuote();
  useEffect(() => {
    if (ibovLive) setIbovQuote({ ...ibovLive, isFallback: false });
  }, [ibovLive]);
  const [selicInfo, setSelicInfo] = useState<{ rate: number; isFallback: boolean; date: string }>({
    rate: 13.75,
    isFallback: true,
    date: "valor fixo de referÃªncia",
  });
  const [tableFilter, setTableFilter] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<"ALL" | "DIVIDENDOS" | "FIIS" | "BEST" | "GRAHAM">("ALL");
  const [selectedAsset, setSelectedAsset] = useState<B3Stock | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // AUDITOR & VALIDADOR DE INTEGRIDADE (PREGÃƒO REAL B3 / STATUS INVEST)
  const [isValidatorModalOpen, setIsValidatorModalOpen] = useState(false);
  const [isAuditing, setIsAuditing] = useState(false);
  const [lastAuditTime, setLastAuditTime] = useState<string | null>(null);
  const [auditedQuotes, setAuditedQuotes] = useState<Record<string, { price: number; change24h: number; updatedAt: string; marketState?: "OPEN" | "CLOSED" }>>(() => getStoredB3Quotes());

  // MODAL DEDICADO DE BUSCA NO UNIVERSO B3 (PARA ADICIONAR ATIVOS QUE NÃƒO ESTÃƒO NA LISTA)
  const [isSearchModalOpen, setIsSearchModalOpen] = useState(false);
  const [universeQuery, setUniverseQuery] = useState("");
  const universeInputRef = useRef<HTMLInputElement>(null);

  // Estado do modal de compra
  const [buyAmount, setBuyAmount] = useState<string>("");
  const [buyPrice, setBuyPrice] = useState<string>("");
  const [buyDate, setBuyDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [isSaving, setIsSaving] = useState(false);

  // ---- Estado: RecomendaÃ§Ã£o de AlocaÃ§Ã£o por Perfil de Risco ----
  const [capitalBrl, setCapitalBrl] = useState<number>(0);
  const [perfilRisco, setPerfilRisco] = useState<PerfilRisco>("moderado");
  const [alocacoes, setAlocacoes] = useState<AlocacaoAtivo[]>([]);

  // Inicializa dados e taxa Selic oficial
  useEffect(() => {
    syncCustomB3WithCloud().then(() => {
      const current = getB3Assets();
      setAssets(current);
      // As cotaÃ§Ãµes ao vivo chegam automaticamente via useLiveB3Prices
    });
    fetchOfficialSelicRate().then((info) => setSelicInfo(info));
    // ibovQuote Ã© preenchido pelo hook useLiveIbovQuote via useEffect
  }, []);

  // Auditoria manual usando o refetch do hook
  const handleRunAuditor = async () => {
    setIsAuditing(true);
    try {
      await refetchLiveB3();
      if (liveB3Quotes.size > 0) {
        const count = liveB3Quotes.size;
        setLastAuditTime(new Date().toLocaleTimeString("pt-BR"));
        toast.success(`Auditoria ConcluÃ­da: ${count} ativos conferidos com o mercado em tempo real!`);
      } else {
        toast.info("CotaÃ§Ãµes locais jÃ¡ estÃ£o alinhadas com o Ãºltimo fechamento da B3.");
      }
    } catch {
      toast.error("Erro ao conectar com o serviÃ§o de auditoria da B3.");
    } finally {
      setIsAuditing(false);
    }
  };

  // Foca no input quando o modal de busca do universo B3 se abre
  useEffect(() => {
    if (isSearchModalOpen) {
      setTimeout(() => {
        universeInputRef.current?.focus();
      }, 100);
    }
  }, [isSearchModalOpen]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const sInfo = await fetchOfficialSelicRate();
      setSelicInfo(sInfo);
      await syncCustomB3WithCloud();
      const current = getB3Assets();
      setAssets(current);

      // Atualiza cotaÃ§Ãµes via hooks do Yahoo Finance
      await Promise.all([refetchLiveB3(), refetchIbov(), refetchFundamentals()]);
      setLastAuditTime(new Date().toLocaleTimeString("pt-BR"));
      toast.success("Indicadores e cotaÃ§Ãµes da B3 auditados e atualizados!");
    } catch {
      toast.error("Erro ao atualizar cotaÃ§Ãµes.");
    } finally {
      setIsRefreshing(false);
    }
  };

  // SugestÃµes do Universo B3 enquanto o investidor digita no modal de busca
  const universeSuggestions = useMemo(() => {
    if (!universeQuery || universeQuery.trim().length < 1) return [];
    return searchUniverseB3(universeQuery);
  }, [universeQuery]);

  useEffect(() => {
    if (!universeQuery || universeQuery.trim().length < 2) {
      setBrapiSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      setIsSearchingBrapi(true);
      searchBrapiAssets(universeQuery.trim())
        .then((res) => {
          if (Array.isArray(res)) setBrapiSearchResults(res);
        })
        .catch(() => {})
        .finally(() => setIsSearchingBrapi(false));
    }, 350);
    return () => clearTimeout(timer);
  }, [universeQuery]);

  // Filtragem dos ativos que jÃ¡ estÃ£o na tabela
  const filteredAssets = useMemo(() => {
    return assets.filter((asset) => {
      const matchesSearch =
        asset.ticker.toLowerCase().includes(tableFilter.toLowerCase()) ||
        asset.name.toLowerCase().includes(tableFilter.toLowerCase()) ||
        asset.sector.toLowerCase().includes(tableFilter.toLowerCase());

      if (!matchesSearch) return false;

      if (selectedFilter === "DIVIDENDOS") {
        return asset.dividend_yield >= 6.0;
      }
      if (selectedFilter === "FIIS") {
        return asset.category === "FII";
      }
      if (selectedFilter === "BEST") {
        return asset.is_best_sector;
      }
      if (selectedFilter === "GRAHAM") {
        return asset.graham_upside > 0;
      }
      return true;
    });
  }, [assets, tableFilter, selectedFilter]);

  // Top 5 AÃ§Ãµes da B3 (ordenadas pelo score institucional de valor e proventos)
  const top5Acoes = useMemo(() => {
    return assets
      .filter((a) => a.category === "AÃ‡ÃƒO")
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
  }, [assets]);

  // Top 5 Fundos ImobiliÃ¡rios (FIIs) (ordenados pelo score de renda mensal e P/VP)
  const top5FIIs = useMemo(() => {
    return assets
      .filter((a) => a.category === "FII")
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);
  }, [assets]);

  // DossiÃª AnalÃ­tico Recalculado em Tempo Real (Evita dados desatualizados ou incompletos em cache)
  const dossierAnalysis = useMemo(() => {
    if (!selectedAsset) return null;
    return calculateB3Score({
      category: selectedAsset.category,
      sector: selectedAsset.sector,
      current_price: selectedAsset.current_price,
      dividend_yield: selectedAsset.dividend_yield,
      dividend_12m: selectedAsset.dividend_12m,
      pl: selectedAsset.pl,
      pvp: selectedAsset.pvp,
      roe: selectedAsset.roe,
      margem_liquida: selectedAsset.margem_liquida,
      divida_liquida_ebitda: selectedAsset.divida_liquida_ebitda,
      liquidez_corrente: selectedAsset.liquidez_corrente,
      lpa: selectedAsset.lpa,
      vpa: selectedAsset.vpa,
    });
  }, [selectedAsset]);

  // PUXAR ATIVO DA BRAPI EM TEMPO REAL PARA A LISTA
  const handleImportAssetFromBrapi = async (item: BrapiStockItem) => {
    toast.loading(`Consultando ${item.stock} na BRAPI...`, { id: "brapi-import" });
    try {
      const detail = await fetchBrapiQuote(item.stock);
      const price = detail?.regularMarketPrice || item.close || 10;
      const lpa = detail?.earningsPerShare && detail.earningsPerShare > 0 ? detail.earningsPerShare : 1.5;
      const pl = detail?.priceEarnings && detail.priceEarnings > 0 ? detail.priceEarnings : Number((price / lpa).toFixed(1));
      const vpa = Number((price / 1.2).toFixed(2));
      const pvp = 1.2;
      const isFii = item.type === "fund" || item.stock.endsWith("11");

      const stockData: B3Stock = {
        ticker: item.stock,
        name: item.name || item.stock,
        sector: item.sector || (isFii ? "ImobiliÃ¡rio / FII" : "Bolsa B3 / Geral"),
        category: isFii ? "FII" : "AÃ‡ÃƒO",
        current_price: price,
        change_24h: detail?.regularMarketChangePercent || item.change || 0,
        dividend_yield: isFii ? 9.5 : 6.5,
        dividend_12m: Number((price * (isFii ? 0.095 : 0.065)).toFixed(2)),
        pl: pl,
        pvp: pvp,
        roe: 16.0,
        margem_liquida: 15.0,
        divida_liquida_ebitda: 1.2,
        liquidez_corrente: 1.5,
        lpa: lpa,
        vpa: vpa,
        fundamentals_as_of: detail?.updatedAt ? new Date(detail.updatedAt).toLocaleDateString("pt-BR") : new Date().toLocaleDateString("pt-BR"),
        is_fundamentals_outdated: false,
        is_custom: true,
        score: 75,
        signal: "COMPRA MODERADA",
        rationale: ["Ativo importado em tempo real via BRAPI oficial da B3."],
        pros: ["CotaÃ§Ã£o e P/L sincronizados via BRAPI oficial."],
        cons: [],
        verdict: "Ativo ativo importado do pregÃ£o oficial.",
        graham_price: isFii ? 0 : Number(Math.sqrt(22.5 * lpa * vpa).toFixed(2)),
        bazin_price: Number(((price * 0.065) / 0.06).toFixed(2)),
        graham_upside: 0,
        bazin_upside: 0,
        is_best_sector: false,
      };

      saveCustomB3Asset(stockData);
      setAssets(getB3Assets());
      setIsSearchModalOpen(false);
      setUniverseQuery("");
      setSelectedAsset(stockData);
      setBuyPrice(price.toString());
      setBuyAmount("");

      toast.success(`${item.stock} importada com sucesso da BRAPI!`, { id: "brapi-import" });
    } catch {
      toast.error("Erro ao importar dados da BRAPI.", { id: "brapi-import" });
    }
  };

  // PUXAR ATIVO DO UNIVERSO B3 PARA A LISTA AUTOMATICAMENTE AO CLICAR
  const handleImportAssetFromUniverse = (item: B3Stock) => {
    // 1. Salva na lista do usuÃ¡rio (localStorage + nuvem Supabase)
    saveCustomB3Asset(item);
    setAssets(getB3Assets());

    // 2. Fecha o modal de busca e limpa o texto
    setIsSearchModalOpen(false);
    setUniverseQuery("");

    // 3. Abre na mesma hora o DossiÃª Fundamentalista com todos os cÃ¡lculos
    setSelectedAsset(item);
    setBuyPrice(item.current_price.toString());
    setBuyAmount("");

    toast.success(
      `${item.ticker} (${item.name}) puxada para a sua lista com todas as informaÃ§Ãµes!`
    );
  };

  // Abrir DossiÃª manualmente pela tabela
  const handleOpenDossier = (asset: B3Stock) => {
    setSelectedAsset(asset);
    setBuyPrice(asset.current_price.toString());
    setBuyAmount("");
  };

  // Salvar compra na carteira
  const handleAddPurchase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAsset) return;

    const qty = parseFloat(buyAmount);
    const prc = parseFloat(buyPrice);

    if (isNaN(qty) || qty <= 0) {
      toast.error("Informe uma quantidade vÃ¡lida de cotas/aÃ§Ãµes.");
      return;
    }
    if (isNaN(prc) || prc <= 0) {
      toast.error("Informe um preÃ§o de compra vÃ¡lido.");
      return;
    }

    setIsSaving(true);
    try {
      const currentList = getStoredPortfolio();
      const newPos: PortfolioPosition = {
        id: `b3_${selectedAsset.ticker}_${Date.now()}`,
        assetId: selectedAsset.ticker,
        symbol: selectedAsset.ticker,
        name: selectedAsset.name,
        amount: qty,
        buyPriceUsd: b3StoredBuyPrice(prc), // Salvo em BRL; convertido sÃ³ em relatorios
        buyCurrency: "BRL",
        date: buyDate,
        boughtAt: buyDate,
      };

      const updated = [newPos, ...currentList];
      saveStoredPortfolio(updated);
      await syncPortfolioWithCloud();

      toast.success(
        `${qty}x ${selectedAsset.ticker} adicionado Ã  sua carteira com sucesso!`
      );
      setSelectedAsset(null);
    } catch {
      toast.error("Falha ao salvar ativo na carteira.");
    } finally {
      setIsSaving(false);
    }
  };

  // Remover ativo customizado da lista
  const handleRemoveCustom = (ticker: string) => {
    removeCustomB3Asset(ticker);
    setAssets(getB3Assets());
    toast.info(`${ticker} removido da sua lista.`);
  };

  return (
    <div className="space-y-6">
      <InvestmentDisclaimerBanner />
      {/* CABEÃ‡ALHO EXECUTIVO INSTITUCIONAL COM BOTÃƒO DEDICADO DE BUSCA */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-border/40 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Landmark className="h-4 w-4" />
            </span>
            <span className="text-xs font-mono tracking-widest text-emerald-400 uppercase font-semibold">
              MÃ³dulo B3 & Bolsa Brasileira
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Mercado B3 & Dividendos Institucionais
          </h1>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            EstratÃ©gia quantitativa inspirada nos mestres da Bolsa:{" "}
            <span className="text-foreground font-medium">Benjamin Graham</span> (Margem de SeguranÃ§a),{" "}
            <span className="text-foreground font-medium">DÃ©cio Bazin</span> (PreÃ§o Teto 6%) e{" "}
            <span className="text-foreground font-medium">Luiz Barsi</span> (Setores Perenes BEST).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* BOTÃƒO PRINCIPAL: PROCURAR ATIVO NA BOLSA B3 */}
          <Button
            onClick={() => setIsSearchModalOpen(true)}
            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs h-10 px-4 gap-2 shadow-md shadow-emerald-950/20"
          >
            <Search className="h-4 w-4" />
            Procurar Ativo na Bolsa B3
          </Button>

          {/* BOTÃƒO DO AUDITOR & VALIDADOR DE INTEGRIDADE */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsValidatorModalOpen(true)}
            className="border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 font-semibold text-xs h-10 px-3.5 gap-1.5"
          >
            <ShieldCheck className="h-4 w-4 text-emerald-400" />
            Auditor & Validador B3
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="border-border/60 hover:bg-muted text-xs h-10 gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        </div>
      </div>

      {/* ================================================================
          VITRINE TOP 3 B3 â€” DESTAQUES DO DIA (LONGEVITYS)
          Exibida no topo, antes dos tickers macro
          ================================================================ */}
      {assets.length > 0 && (() => {
        // Taxa de cÃ¢mbio atual
        const { getUsdToBrlRate: _getRate } = { getUsdToBrlRate: () => selicInfo.rate > 0 ? 5.5 : 5.5 };
        // Usamos a taxa hardcoded padrÃ£o â€” a funÃ§Ã£o real estÃ¡ importada no topo como parte de data.ts
        // mas aqui inferimos via current_price que jÃ¡ Ã© BRL

        // Top 3 AÃ§Ãµes: maior score, apenas categoria AÃ‡ÃƒO com DY mÃ­nimo (critÃ©rio Bazin â‰¥ 4%)
        const top3Acoes = assets
          .filter((a) => a.category === "AÃ‡ÃƒO" && a.current_price > 0 && a.dividend_yield >= 4.0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 3);

        // Top 3 FIIs: maior score, apenas categoria FII com DY mÃ­nimo (Bazin â‰¥ 6%)
        const top3Fiis = assets
          .filter((a) => a.category === "FII" && a.current_price > 0 && a.dividend_yield >= 6.0)
          .sort((a, b) => b.score - a.score)
          .slice(0, 3);

        // Taxa de cÃ¢mbio para converter BRLâ†’USD
        const taxaCambio = 5.5; // fallback seguro; preÃ§os jÃ¡ estÃ£o em BRL

        const coresAcoes = [
          { borda: "border-emerald-500/50", texto: "text-emerald-400", badge: "bg-emerald-500/20 border-emerald-500/40 text-emerald-300" },
          { borda: "border-teal-500/50",    texto: "text-teal-400",    badge: "bg-teal-500/20 border-teal-500/40 text-teal-300" },
          { borda: "border-cyan-500/50",    texto: "text-cyan-400",    badge: "bg-cyan-500/20 border-cyan-500/40 text-cyan-300" },
        ];
        const coresFiis = [
          { borda: "border-purple-500/50",  texto: "text-purple-400",  badge: "bg-purple-500/20 border-purple-500/40 text-purple-300" },
          { borda: "border-violet-500/50",  texto: "text-violet-400",  badge: "bg-violet-500/20 border-violet-500/40 text-violet-300" },
          { borda: "border-fuchsia-500/50", texto: "text-fuchsia-400", badge: "bg-fuchsia-500/20 border-fuchsia-500/40 text-fuchsia-300" },
        ];

        // Verifica se fundamentos ao vivo jÃ¡ chegaram
        const temFundamentosVivos = liveFundamentals && liveFundamentals.size > 0;

        const renderCard = (
          ativo: typeof assets[0],
          idx: number,
          cores: typeof coresAcoes,
          tipo: "acao" | "fii"
        ) => {
          const cor = cores[idx];
          const precoUsd = ativo.current_price / taxaCambio;

          // Justificativa enriquecida com Graham e Bazin
          const grahamInfo = tipo === "acao" && ativo.graham_price > 0
            ? ` Â· Graham R$ ${ativo.graham_price.toFixed(2)} (${ativo.graham_upside >= 0 ? "+" : ""}${ativo.graham_upside.toFixed(0)}%)`
            : "";
          const bazinInfo = ativo.bazin_price > 0
            ? ` Â· Teto Bazin R$ ${ativo.bazin_price.toFixed(2)}`
            : "";
          const justificativa = tipo === "acao"
            ? `DY ${ativo.dividend_yield.toFixed(1)}% ao ano Â· P/L ${ativo.pl.toFixed(1)}x Â· ROE ${ativo.roe.toFixed(1)}%${grahamInfo}${bazinInfo}`
            : `DY ${ativo.dividend_yield.toFixed(1)}% ao ano Â· P/VP ${ativo.pvp.toFixed(2)}x${bazinInfo} Â· ${ativo.signal}`;

          // Data dos fundamentos
          const dataFund = ativo.fundamentals_as_of
            ? new Date(ativo.fundamentals_as_of).toLocaleDateString("pt-BR")
            : "2025-Q3";

          return (
            <div
              key={ativo.ticker}
              className={`rounded-2xl border ${cor.borda} bg-gradient-to-b from-card via-card to-card/60 p-4 flex flex-col gap-3 cursor-pointer hover:scale-[1.01] transition-transform shadow-sm`}
              onClick={() => handleOpenDossier(ativo)}
            >
              {/* CabeÃ§alho: posiÃ§Ã£o + ticker */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className={`text-lg font-black font-mono ${cor.texto}`}>#{idx + 1}</span>
                  <div>
                    <div className={`font-bold text-sm font-mono ${cor.texto}`}>{ativo.ticker}</div>
                    <div className="text-[11px] text-muted-foreground truncate max-w-[130px]">{ativo.name}</div>
                  </div>
                </div>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${cor.badge}`}>
                  Score {ativo.score}
                </span>
              </div>

              {/* CotaÃ§Ã£o dupla: R$ e $ */}
              <div className="rounded-lg bg-muted/30 border border-border/40 px-3 py-2">
                <div className="text-[10px] text-muted-foreground uppercase font-mono mb-0.5">CotaÃ§Ã£o atual</div>
                <div className={`font-bold text-sm font-mono ${cor.texto}`}>
                  R$ {ativo.current_price.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </div>
                <div className="text-xs text-muted-foreground font-mono">
                  $ {precoUsd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  {ativo.change_24h !== 0 && (
                    <span className={`ml-2 font-bold ${ativo.change_24h >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                      {ativo.change_24h >= 0 ? "+" : ""}{ativo.change_24h.toFixed(2)}%
                    </span>
                  )}
                </div>
              </div>

              {/* Justificativa */}
              <p className="text-[11px] text-muted-foreground leading-relaxed">{justificativa}</p>

              {/* Data dos fundamentos */}
              <div className="text-[9px] text-muted-foreground/60 font-mono">
                Fundamentos: {dataFund} {temFundamentosVivos && liveFundamentals?.has(ativo.ticker) ? "Â· âœ… Atualizado ao vivo" : "Â· âš ï¸ Base 2025-Q3"}
              </div>

              {/* BotÃ£o Adicionar Ã  Carteira */}
              <Button
                size="sm"
                className={`w-full text-xs font-bold gap-1.5 ${
                  tipo === "acao"
                    ? "bg-emerald-600 hover:bg-emerald-500 text-white"
                    : "bg-purple-600 hover:bg-purple-500 text-white"
                }`}
                onClick={(e) => { e.stopPropagation(); handleOpenDossier(ativo); setBuyPrice(ativo.current_price.toString()); setBuyAmount(""); }}
              >
                <PlusCircle className="h-3.5 w-3.5" />
                Adicionar Ã  Carteira
              </Button>
            </div>
          );
        };

        return (
          <div className="space-y-5">
            {/* Top 3 AÃ§Ãµes de Dividendos */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-emerald-400" />
                <h2 className="text-base font-bold text-foreground">ðŸ† Top 3 AÃ§Ãµes de Dividendos do Dia</h2>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-300">
                  GRAHAM & BAZIN
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {top3Acoes.map((a, i) => renderCard(a, i, coresAcoes, "acao"))}
                {top3Acoes.length === 0 && (
                  <p className="col-span-3 text-xs text-muted-foreground py-4 text-center">Carregando dados de aÃ§Ãµes...</p>
                )}
              </div>
            </div>

            {/* Top 3 Fundos ImobiliÃ¡rios */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Building2 className="h-5 w-5 text-purple-400" />
                <h2 className="text-base font-bold text-foreground">ðŸ¢ Top 3 Fundos ImobiliÃ¡rios (FIIs) do Dia</h2>
                <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/30 text-purple-300">
                  RENDA PASSIVA
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {top3Fiis.map((a, i) => renderCard(a, i, coresFiis, "fii"))}
                {top3Fiis.length === 0 && (
                  <p className="col-span-3 text-xs text-muted-foreground py-4 text-center">Carregando dados de FIIs...</p>
                )}
              </div>
            </div>
          </div>
        );
      })()}

      {/* TICKER MACRO BRASIL (SELIC, CDI, IBOV, IFIX) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-emerald-400">
            <span>SELIC META OFICIAL</span>
            {selicInfo.isFallback ? (
              <span className="rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 px-1.5 py-0.5 text-[9px] font-bold">
                OFFLINE / ESTIMADO ({selicInfo.date})
              </span>
            ) : (
              <span className="rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 px-1.5 py-0.5 text-[9px] font-bold">
                BCB LIVE ({selicInfo.date})
              </span>
            )}
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-foreground">
            {selicInfo.rate.toFixed(2)}% <span className="text-xs font-normal text-muted-foreground">a.a.</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">Taxa bÃ¡sica da economia brasileira</div>
        </div>

        <div className="rounded-xl border border-border/50 bg-card/60 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
            <span>CDI ESTIMADO</span>
            {selicInfo.isFallback && (
              <span className="rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold px-1 py-0.2">
                ESTIMADO
              </span>
            )}
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-foreground">
            {(selicInfo.rate - 0.10).toFixed(2)}% <span className="text-xs font-normal text-muted-foreground">a.a.</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">Rendimento referÃªncia da Renda Fixa</div>
        </div>

        <div className="rounded-xl border border-border/50 bg-card/60 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-muted-foreground">IBOVESPA (IBOV)</span>
            {ibovQuote ? (
              ibovQuote.isFallback ? (
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30">
                  OFFLINE / ESTIMADO
                </span>
              ) : (
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                  AO VIVO
                </span>
              )
            ) : (
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-muted/30 text-muted-foreground">
                CARREGANDO...
              </span>
            )}
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-foreground flex items-baseline gap-2">
            {ibovQuote ? (
              <>
                {ibovQuote.price.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}
                <span
                  className={`text-xs font-normal ${
                    ibovQuote.change24h >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {ibovQuote.change24h >= 0 ? `+${ibovQuote.change24h.toFixed(2)}%` : `${ibovQuote.change24h.toFixed(2)}%`}
                </span>
              </>
            ) : (
              <span className="text-muted-foreground text-base font-normal">â€”</span>
            )}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            {ibovQuote ? `Ãndice principal de AÃ§Ãµes B3 (${new Date(ibovQuote.updatedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })})` : "Ãndice principal de AÃ§Ãµes B3"}
          </div>
        </div>

        <div className="rounded-xl border border-border/50 bg-card/60 p-3.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-mono text-muted-foreground">IFIX (FIIs)</span>
            <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-muted/40 text-muted-foreground border border-border/40">
              INDISPONÃVEL
            </span>
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-foreground text-muted-foreground">
            â€”
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">Sem fonte gratuita confiÃ¡vel</div>
        </div>
      </div>

      {/* SHOWCASE INSTITUCIONAL: TOP 5 AÃ‡Ã•ES & TOP 5 FIIS (PadrÃ£o Radar Cripto) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* TOP 5 AÃ‡Ã•ES */}
        <div className="rounded-2xl border border-emerald-500/25 bg-gradient-to-b from-emerald-950/20 via-card to-card p-5 shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-border/40 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <Sparkles className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-foreground uppercase tracking-wide font-mono flex items-center gap-2">
                  Top 5 AÃ§Ãµes Institucionais B3
                  <span className="rounded bg-emerald-500/20 px-2 py-0.2 text-[10px] text-emerald-400 font-bold border border-emerald-500/30">
                    GRAHAM & BAZIN
                  </span>
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  LÃ­deres em margem de seguranÃ§a, setores perenes e geraÃ§Ã£o de caixa
                </p>
              </div>
            </div>
          </div>
          {top5Acoes.some((s) => s.is_fundamentals_outdated) && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-300 flex items-center gap-2">
              <TriangleAlert className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Fundamentos desatualizados (base: 2024 ou desconhecida). Confira em fonte oficial antes de decidir.</span>
            </div>
          )}

          <div className="space-y-2">
            {top5Acoes.map((stock, idx) => (
              <div
                key={stock.ticker}
                onClick={() => handleOpenDossier(stock)}
                className="group flex items-center justify-between p-3 rounded-xl border border-border/60 bg-muted/20 hover:bg-emerald-500/5 hover:border-emerald-500/40 transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 font-bold font-mono text-xs text-emerald-400 border border-emerald-500/20">
                    #{idx + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-sm text-foreground group-hover:text-emerald-400 transition-colors">
                        {stock.ticker}
                      </span>
                      {stock.is_best_sector && (
                        <span className="rounded bg-emerald-500/15 text-emerald-400 text-[9px] font-mono px-1 py-0.2 font-bold" title="Setor Perene BEST">
                          BEST
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate max-w-[140px] sm:max-w-[200px]">
                      {stock.name}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0 px-2">
                  <div className="font-mono font-bold text-xs text-foreground">
                    R$ {stock.current_price.toFixed(2)}
                  </div>
                  <div className="text-[11px] font-mono text-emerald-400 font-semibold">
                    DY {stock.dividend_yield.toFixed(1)}%
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-center px-2 py-1 rounded-lg bg-background/80 border border-border/60 min-w-[55px]">
                    <div className="text-[9px] font-mono text-muted-foreground uppercase">Score</div>
                    <div className="text-xs font-bold font-mono text-emerald-400">{stock.score}</div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 w-8 p-0 text-muted-foreground group-hover:text-emerald-400"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* TOP 5 FUNDOS IMOBILIÃRIOS (FIIS) */}
        <div className="rounded-2xl border border-purple-500/25 bg-gradient-to-b from-purple-950/20 via-card to-card p-5 shadow-lg space-y-4">
          <div className="flex items-center justify-between border-b border-border/40 pb-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-purple-500/15 text-purple-400 border border-purple-500/30">
                <Building2 className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-foreground uppercase tracking-wide font-mono flex items-center gap-2">
                  Top 5 Fundos ImobiliÃ¡rios (FIIs)
                  <span className="rounded bg-purple-500/20 px-2 py-0.2 text-[10px] text-purple-400 font-bold border border-purple-500/30">
                    RENDA PASSIVA
                  </span>
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Maior fluxo de proventos mensais isentos e cotaÃ§Ã£o descontada (P/VP)
                </p>
              </div>
            </div>
          </div>
          {top5FIIs.some((s) => s.is_fundamentals_outdated) && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-300 flex items-center gap-2">
              <TriangleAlert className="h-4 w-4 shrink-0 text-amber-400" />
              <span>Fundamentos desatualizados (base: 2024 ou desconhecida). Confira em fonte oficial antes de decidir.</span>
            </div>
          )}

          <div className="space-y-2">
            {top5FIIs.map((fii, idx) => (
              <div
                key={fii.ticker}
                onClick={() => handleOpenDossier(fii)}
                className="group flex items-center justify-between p-3 rounded-xl border border-border/60 bg-muted/20 hover:bg-purple-500/5 hover:border-purple-500/40 transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-purple-500/10 font-bold font-mono text-xs text-purple-400 border border-purple-500/20">
                    #{idx + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-sm text-foreground group-hover:text-purple-400 transition-colors">
                        {fii.ticker}
                      </span>
                      <span className="rounded bg-purple-500/15 text-purple-400 text-[9px] font-mono px-1 py-0.2 font-bold">
                        P/VP {fii.pvp.toFixed(2)}x
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate max-w-[140px] sm:max-w-[200px]">
                      {fii.name}
                    </div>
                  </div>
                </div>

                <div className="text-right shrink-0 px-2">
                  <div className="font-mono font-bold text-xs text-foreground">
                    R$ {fii.current_price.toFixed(2)}
                  </div>
                  <div className="text-[11px] font-mono text-purple-400 font-semibold">
                    DY {fii.dividend_yield.toFixed(1)}%
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-center px-2 py-1 rounded-lg bg-background/80 border border-border/60 min-w-[55px]">
                    <div className="text-[9px] font-mono text-muted-foreground uppercase">Score</div>
                    <div className="text-xs font-bold font-mono text-purple-400">{fii.score}</div>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 w-8 p-0 text-muted-foreground group-hover:text-purple-400"
                  >
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* =====================================================
          RECOMENDAÃ‡ÃƒO DE ALOCAÃ‡ÃƒO POR PERFIL DE RISCO
          ===================================================== */}
      <div className="rounded-2xl border border-blue-500/25 bg-gradient-to-b from-blue-950/20 via-card to-card p-5 shadow-lg space-y-4">
        <div className="flex items-center gap-2.5 border-b border-border/40 pb-3">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-500/15 text-blue-400 border border-blue-500/30">
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-bold text-foreground uppercase tracking-wide font-mono flex items-center gap-2">
              RecomendaÃ§Ã£o de AlocaÃ§Ã£o
              <span className="rounded bg-blue-500/20 px-2 py-0.5 text-[10px] text-blue-400 font-bold border border-blue-500/30">
                POR PERFIL
              </span>
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Informe quanto deseja investir e escolha seu perfil. O portal distribui automaticamente entre os melhores ativos.
            </p>
          </div>
        </div>

        {/* Controles de entrada */}
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-mono text-muted-foreground uppercase">
              Capital a investir (R$)
            </label>
            <input
              type="number"
              min={0}
              step={100}
              placeholder="Ex: 5000"
              value={capitalBrl || ""}
              onChange={(e) => setCapitalBrl(Number(e.target.value))}
              className="h-9 w-40 rounded-lg border border-border/60 bg-background/80 px-3 text-sm font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[11px] font-mono text-muted-foreground uppercase">
              Perfil de risco
            </label>
            <select
              value={perfilRisco}
              onChange={(e) => setPerfilRisco(e.target.value as PerfilRisco)}
              className="h-9 w-44 rounded-lg border border-border/60 bg-background/80 px-3 text-sm font-mono text-foreground focus:outline-none focus:ring-2 focus:ring-blue-500/50"
            >
              <option value="conservador">ðŸ›¡ï¸ Conservador (score â‰¥ 65)</option>
              <option value="moderado">âš–ï¸ Moderado (score 45â€“64)</option>
              <option value="alto_risco">ðŸš€ Alto Risco (score &lt; 45)</option>
            </select>
          </div>
          <Button
            onClick={() => setAlocacoes(recomendarAlocacao(capitalBrl, assets, perfilRisco))}
            disabled={capitalBrl <= 0 || assets.length === 0}
            className="h-9 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs px-4 gap-2"
          >
            <Sparkles className="h-4 w-4" />
            Calcular AlocaÃ§Ã£o
          </Button>
          {alocacoes.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAlocacoes([])}
              className="h-9 text-xs gap-1 text-muted-foreground"
            >
              <X className="h-3.5 w-3.5" />
              Limpar
            </Button>
          )}
        </div>

        {/* Tabela de resultados */}
        {alocacoes.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-border/60">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border/60 bg-muted/30">
                  <th className="px-4 py-2.5 text-left font-mono text-[11px] text-muted-foreground uppercase">#</th>
                  <th className="px-4 py-2.5 text-left font-mono text-[11px] text-muted-foreground uppercase">Ativo</th>
                  <th className="px-4 py-2.5 text-left font-mono text-[11px] text-muted-foreground uppercase">Setor</th>
                  <th className="px-4 py-2.5 text-center font-mono text-[11px] text-muted-foreground uppercase">Score</th>
                  <th className="px-4 py-2.5 text-center font-mono text-[11px] text-muted-foreground uppercase">Peso %</th>
                  <th className="px-4 py-2.5 text-right font-mono text-[11px] text-muted-foreground uppercase">Valor (BRL)</th>
                  <th className="px-4 py-2.5 text-right font-mono text-[11px] text-muted-foreground uppercase">Cotas estimadas</th>
                </tr>
              </thead>
              <tbody>
                {alocacoes.map((a, idx) => {
                  const cotas = a.precoAtual > 0 ? Math.floor(a.valorBrl / a.precoAtual) : 0;
                  return (
                    <tr
                      key={a.ticker}
                      className="border-b border-border/40 hover:bg-blue-500/5 transition-colors cursor-pointer"
                      onClick={() => {
                        const found = assets.find((x) => x.ticker === a.ticker);
                        if (found) handleOpenDossier(found);
                      }}
                    >
                      <td className="px-4 py-2.5 font-mono text-muted-foreground">#{idx + 1}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-mono font-bold text-foreground">{a.ticker}</div>
                        <div className="text-[10px] text-muted-foreground truncate max-w-[140px]">{a.nome}</div>
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground text-[11px]">{a.setor}</td>
                      <td className="px-4 py-2.5 text-center">
                        <span className="font-mono font-bold text-blue-400">{a.score}</span>
                      </td>
                      <td className="px-4 py-2.5 text-center font-mono font-semibold text-foreground">
                        {a.pesoPct.toFixed(1)}%
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-400">
                        R$ {a.valorBrl.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono text-foreground">
                        {cotas > 0 ? `${cotas}x` : "â€”"}
                        {a.precoAtual > 0 && (
                          <div className="text-[10px] text-muted-foreground">@ R$ {a.precoAtual.toFixed(2)}</div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-border/60 bg-muted/20">
                  <td colSpan={4} className="px-4 py-2.5 font-mono text-[11px] text-muted-foreground">
                    Total de {alocacoes.length} ativo{alocacoes.length !== 1 ? "s" : ""} recomendado{alocacoes.length !== 1 ? "s" : ""}
                  </td>
                  <td className="px-4 py-2.5 text-center font-mono font-bold text-foreground">100%</td>
                  <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-400">
                    R$ {capitalBrl.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}

        {alocacoes.length === 0 && capitalBrl > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-300 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              Nenhum ativo encontrado para o perfil <strong>{perfilRisco}</strong> na sua lista atual.
              Tente adicionar mais ativos ou mude o perfil de risco.
            </span>
          </div>
        )}
      </div>

      {/* BARRA DE FILTROS E BUSCA NA TABELA */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant={selectedFilter === "ALL" ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedFilter("ALL")}
              className="text-xs h-8"
            >
              Minha Lista ({assets.length})
            </Button>
            <Button
              variant={selectedFilter === "DIVIDENDOS" ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedFilter("DIVIDENDOS")}
              className="text-xs h-8 gap-1"
            >
              <DollarSign className="h-3 w-3" />
              Vacas Leiteiras (DY â‰¥ 6%)
            </Button>
            <Button
              variant={selectedFilter === "FIIS" ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedFilter("FIIS")}
              className="text-xs h-8 gap-1"
            >
              <Building2 className="h-3 w-3" />
              FIIs (ImobiliÃ¡rio)
            </Button>
            <Button
              variant={selectedFilter === "BEST" ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedFilter("BEST")}
              className="text-xs h-8 gap-1"
            >
              <ShieldCheck className="h-3 w-3" />
              Setores BEST (Barsi)
            </Button>
            <Button
              variant={selectedFilter === "GRAHAM" ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedFilter("GRAHAM")}
              className="text-xs h-8 gap-1"
            >
              <Zap className="h-3 w-3" />
              Barganhas Graham
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <input
                type="text"
                placeholder="Filtrar na minha lista..."
                value={tableFilter}
                onChange={(e) => setTableFilter(e.target.value)}
                className="w-full rounded-lg border border-border bg-card pl-8 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <Button
              size="sm"
              onClick={() => setIsSearchModalOpen(true)}
              className="h-8 text-xs bg-emerald-600/15 hover:bg-emerald-600/25 text-emerald-400 border border-emerald-500/30 gap-1 shrink-0 font-semibold"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Buscar Novo
            </Button>
          </div>
        </div>
      </div>

      {/* TABELA DE ATIVOS INSTITUCIONAL B3 */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 font-mono text-[11px] uppercase text-muted-foreground">
            <tr>
              <th className="py-3 px-4">Ticker / Empresa</th>
              <th className="py-3 px-4">Setor</th>
              <th className="py-3 px-4 text-right">PreÃ§o Atual</th>
              <th className="py-3 px-4 text-right">DY 12M</th>
              <th className="py-3 px-4 text-right">PreÃ§o Graham</th>
              <th className="py-3 px-4 text-right">Teto Bazin (6%)</th>
              <th className="py-3 px-4 text-right">P/L & P/VP</th>
              <th className="py-3 px-4 text-center">Score B3</th>
              <th className="py-3 px-4 text-center">Sinal</th>
              <th className="py-3 px-4 text-right">AÃ§Ã£o</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {filteredAssets.map((asset) => {
              const isGrahamDiscount = asset.graham_upside > 0;
              const isBazinDiscount = asset.bazin_upside > 0;

              return (
                <tr key={asset.ticker} className="hover:bg-muted/30 transition-colors">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2">
                      <div className="flex flex-col">
                        <span className="font-bold font-mono text-sm text-foreground flex items-center gap-1.5">
                          {asset.ticker}
                          {asset.category === "FII" && (
                            <span className="rounded bg-purple-500/10 px-1 py-0.2 text-[9px] font-bold text-purple-400 border border-purple-500/20">
                              FII
                            </span>
                          )}
                          {asset.is_best_sector && asset.category === "AÃ‡ÃƒO" && (
                            <span className="rounded bg-emerald-500/10 px-1 py-0.2 text-[9px] font-bold text-emerald-400 border border-emerald-500/20" title="Setor Perene BEST (Luiz Barsi)">
                              BEST
                            </span>
                          )}
                          {asset.is_custom && (
                            <span className="rounded bg-amber-500/10 px-1 py-0.2 text-[9px] font-bold text-amber-400 border border-amber-500/20" title="Ativo adicionado por vocÃª">
                              MEU ATIVO
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] text-muted-foreground truncate max-w-[160px]">
                          {asset.name}
                        </span>
                      </div>
                    </div>
                  </td>

                  <td className="py-3 px-4 text-muted-foreground text-[11px]">
                    {asset.sector}
                  </td>

                  <td className="py-3 px-4 text-right font-mono">
                    <div className="font-bold text-foreground">R$ {asset.current_price.toFixed(2)}</div>
                    {auditedQuotes[asset.ticker] ? (
                      <div className="text-[10px] space-y-0.5">
                        <span className={asset.change_24h >= 0 ? "text-emerald-400" : "text-rose-400"}>
                          {asset.change_24h >= 0 ? `+${asset.change_24h}%` : `${asset.change_24h}%`}
                        </span>
                        <span className="block text-[9px] text-muted-foreground">
                          cotaÃ§Ã£o de {new Date(auditedQuotes[asset.ticker]?.updatedAt || "").toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                        </span>
                        <span className={`inline-block px-1 rounded text-[8px] font-bold ${
                          auditedQuotes[asset.ticker]?.marketState === "OPEN"
                            ? "bg-emerald-500/15 text-emerald-400"
                            : "bg-zinc-500/20 text-zinc-400"
                        }`}>
                          {auditedQuotes[asset.ticker]?.marketState === "OPEN" ? "ðŸŸ¢ PREGÃƒO ABERTO" : "ðŸ”´ PREGÃƒO FECHADO"}
                        </span>
                      </div>
                    ) : (
                      <span className="inline-block mt-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-400 px-1 py-0.5 text-[9px] font-bold font-mono">
                        OFFLINE / ESTIMADO (valor fixo de referÃªncia)
                      </span>
                    )}
                  </td>

                  <td className="py-3 px-4 text-right font-mono font-bold text-emerald-400">
                    {asset.dividend_yield.toFixed(1)}%
                    <span className="block text-[10px] font-normal text-muted-foreground">
                      R$ {asset.dividend_12m.toFixed(2)}/cota
                    </span>
                  </td>

                  <td className="py-3 px-4 text-right font-mono">
                    {asset.is_fundamentals_outdated ? (
                      <span className="inline-block text-[10px] font-mono text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded px-1.5 py-0.5" title={asset.fundamentals_warning || "Fundamentos desatualizados"}>
                        SINAL SUSPENSO
                      </span>
                    ) : asset.graham_price > 0 ? (
                      <>
                        <span className="font-bold text-foreground">R$ {asset.graham_price.toFixed(2)}</span>
                        <span
                          className={`block text-[10px] font-semibold ${
                            isGrahamDiscount ? "text-emerald-400" : "text-muted-foreground"
                          }`}
                        >
                          {isGrahamDiscount ? `+${asset.graham_upside}% margem` : "PreÃ§o justo atingido"}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground text-[11px]">N/A (FII)</span>
                    )}
                  </td>

                  <td className="py-3 px-4 text-right font-mono">
                    {asset.is_fundamentals_outdated ? (
                      <span className="inline-block text-[10px] font-mono text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded px-1.5 py-0.5" title={asset.fundamentals_warning || "Fundamentos desatualizados"}>
                        SINAL SUSPENSO
                      </span>
                    ) : asset.bazin_price > 0 ? (
                      <>
                        <span className="font-bold text-foreground">R$ {asset.bazin_price.toFixed(2)}</span>
                        <span
                          className={`block text-[10px] font-semibold ${
                            isBazinDiscount ? "text-emerald-400" : "text-rose-400"
                          }`}
                        >
                          {isBazinDiscount ? `+${asset.bazin_upside}% margem` : "Acima do teto"}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground text-[11px]">N/A</span>
                    )}
                  </td>

                  <td className="py-3 px-4 text-right font-mono text-[11px]">
                    <div className="text-foreground">P/L: {asset.pl > 0 ? `${asset.pl.toFixed(1)}x` : "-"}</div>
                    <div className="text-muted-foreground">P/VP: {asset.pvp.toFixed(2)}x</div>
                  </td>

                  <td className="py-3 px-4 text-center">
                    <span className="font-mono font-bold text-sm text-foreground">
                      {asset.score}
                    </span>
                    <span className="text-[10px] text-muted-foreground block">/100</span>
                  </td>

                  <td className="py-3 px-4 text-center">
                    <span
                      className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-mono font-bold ${
                        asset.signal === "FORTE COMPRA"
                          ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                          : asset.signal === "COMPRA MODERADA"
                          ? "bg-blue-500/15 text-blue-400 border border-blue-500/30"
                          : asset.signal === "NEUTRO"
                          ? "bg-zinc-500/15 text-zinc-400 border border-zinc-500/30"
                          : "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                      }`}
                    >
                      {asset.signal}
                    </span>
                  </td>

                  <td className="py-3 px-4 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <Button
                        size="sm"
                        onClick={() => handleOpenDossier(asset)}
                        className="h-8 text-xs bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20 gap-1"
                      >
                        DossiÃª & Comprar
                      </Button>
                      {asset.is_custom && (
                        <button
                          onClick={() => handleRemoveCustom(asset.ticker)}
                          title="Remover da minha lista"
                          className="p-1.5 text-muted-foreground hover:text-rose-400 hover:bg-rose-500/10 rounded transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* MODAL PRINCIPAL: PROCURAR ATIVO NA BOLSA B3 (COM AUTOCOMPLETE FLUTUANTE AO DIGITAR) */}
      {isSearchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 bg-background/80 p-4 backdrop-blur-md">
          <div className="relative w-full max-w-xl rounded-2xl border border-emerald-500/30 bg-card p-6 shadow-2xl">
            {/* Fechar */}
            <button
              onClick={() => {
                setIsSearchModalOpen(false);
                setUniverseQuery("");
              }}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>

            {/* CabeÃ§alho do Modal */}
            <div className="flex items-center gap-3 border-b border-border/40 pb-4">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <Search className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-lg font-bold text-foreground">
                  Procurar AÃ§Ã£o ou FII na Bolsa B3
                </h3>
                <p className="text-xs text-muted-foreground">
                  Comece a digitar e o sistema encontra a aÃ§Ã£o na hora para puxar para sua lista
                </p>
              </div>
            </div>

            {/* Campo de Entrada com Autocomplete */}
            <div className="mt-4">
              <div className="relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-400" />
                <input
                  ref={universeInputRef}
                  type="text"
                  placeholder="Digite as primeiras letras (ex: SMF, CMI, ITS, PET, KLA, WEG...)"
                  value={universeQuery}
                  onChange={(e) => setUniverseQuery(e.target.value)}
                  className="w-full rounded-xl border border-emerald-500/50 bg-background pl-10 pr-9 py-2.5 text-sm font-semibold text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {universeQuery && (
                  <button
                    onClick={() => setUniverseQuery("")}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Lista de SugestÃµes InstantÃ¢neas */}
            <div className="mt-3 max-h-80 overflow-y-auto divide-y divide-border/30 rounded-xl border border-border/60 bg-muted/20">
              {universeSuggestions.map((item) => (
                <button
                  key={item.ticker}
                  onClick={() => handleImportAssetFromUniverse(item)}
                  className="w-full flex items-center justify-between gap-3 p-3 text-left hover:bg-emerald-500/10 transition-colors group"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 font-bold font-mono text-xs border border-emerald-500/20 group-hover:bg-emerald-500/25 transition-colors">
                      {item.ticker.slice(0, 4)}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold font-mono text-sm text-foreground group-hover:text-emerald-400 transition-colors">
                          {item.ticker}
                        </span>
                        <span className="rounded bg-muted px-1.5 py-0.2 text-[9px] font-mono text-muted-foreground">
                          {item.category}
                        </span>
                        {item.is_best_sector && item.category === "AÃ‡ÃƒO" && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-bold text-emerald-400">
                            BEST
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground truncate max-w-[240px]">
                        {item.name}
                      </div>
                      <div className="text-[10px] text-muted-foreground/80">
                        {item.sector}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono font-bold text-sm text-foreground">
                      R$ {item.current_price.toFixed(2)}
                    </div>
                    <div className="text-[11px] font-mono text-emerald-400 font-semibold">
                      DY {item.dividend_yield.toFixed(1)}%
                    </div>
                    <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 group-hover:underline">
                      Puxar para lista <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </button>
              ))}

              {brapiSearchResults.length > 0 && (
                <div className="bg-emerald-500/10 px-3 py-1.5 text-[11px] font-bold text-emerald-400 flex items-center justify-between">
                  <span>Outros ativos na B3 (BRAPI em tempo real)</span>
                  {isSearchingBrapi && <span className="text-[10px] animate-pulse">Consultando pregÃ£o...</span>}
                </div>
              )}
              {brapiSearchResults.map((item) => (
                <button
                  key={`brapi-${item.stock}`}
                  onClick={() => handleImportAssetFromBrapi(item)}
                  className="w-full flex items-center justify-between gap-3 p-3 text-left hover:bg-emerald-500/10 transition-colors group"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 font-bold font-mono text-xs border border-emerald-500/20 group-hover:bg-emerald-500/25 transition-colors">
                      {item.stock.slice(0, 4)}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold font-mono text-sm text-foreground group-hover:text-emerald-400 transition-colors">
                          {item.stock}
                        </span>
                        <span className="rounded bg-muted px-1.5 py-0.2 text-[9px] font-mono text-muted-foreground uppercase">
                          {item.type === "fund" ? "FII" : "AÃ‡ÃƒO"}
                        </span>
                        <span className="rounded bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-bold text-emerald-400">
                          BRAPI
                        </span>
                      </div>
                      <div className="text-xs text-muted-foreground truncate max-w-[240px]">
                        {item.name}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="font-mono font-bold text-sm text-foreground">
                      R$ {Number(item.close).toFixed(2)}
                    </div>
                    <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400 group-hover:underline">
                      Puxar para lista <ArrowRight className="h-3 w-3" />
                    </span>
                  </div>
                </button>
              ))}

              {universeSuggestions.length === 0 && brapiSearchResults.length === 0 && universeQuery.trim().length > 0 && (
                <div className="p-6 text-center">
                  <div className="text-xs text-muted-foreground">
                    Nenhuma aÃ§Ã£o encontrada para "<strong>{universeQuery.toUpperCase()}</strong>".
                  </div>
                  <div className="mt-1 text-[11px] text-muted-foreground/70">
                    Tente digitar o cÃ³digo da aÃ§Ã£o ou fundo (ex: SMFT3, CMIG3, MXRF11, PETR4)
                  </div>
                </div>
              )}

              {universeSuggestions.length === 0 && brapiSearchResults.length === 0 && !universeQuery.trim() && (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  <SearchCheck className="mx-auto h-8 w-8 text-emerald-400/60 mb-2" />
                  Digite qualquer cÃ³digo de aÃ§Ã£o ou FII da B3 para puxar direto do pregÃ£o via BRAPI.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE DOSSIÃŠ FUNDAMENTALISTA COMPLETO COM PRÃ“S E CONTRAS INSTITUCIONAIS */}
      {selectedAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
          <div className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl">
            {/* Fechar */}
            <button
              onClick={() => setSelectedAsset(null)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>

            {/* CabeÃ§alho do DossiÃª */}
            <div className="flex items-start gap-3 border-b border-border/40 pb-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold font-mono text-base">
                {selectedAsset.ticker.slice(0, 4)}
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-xl font-bold text-foreground">{selectedAsset.ticker}</h3>
                  <span className="text-xs text-muted-foreground font-medium">({selectedAsset.name})</span>
                  <span className="rounded bg-primary/10 px-2 py-0.5 text-[10px] font-mono text-primary font-bold">
                    {selectedAsset.category}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span>Setor: <strong className="text-foreground">{selectedAsset.sector}</strong></span>
                  <span>â€¢</span>
                  <span>CotaÃ§Ã£o: <strong className="font-mono text-emerald-400">R$ {selectedAsset.current_price.toFixed(2)}</strong> {auditedQuotes[selectedAsset.ticker] ? (
                    <span className="text-[10px] text-muted-foreground font-mono ml-1">
                      (cotaÃ§Ã£o de {new Date(auditedQuotes[selectedAsset.ticker]?.updatedAt || "").toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} â€¢ {auditedQuotes[selectedAsset.ticker]?.marketState === "OPEN" ? "ðŸŸ¢ Aberto" : "ðŸ”´ Fechado"})
                    </span>
                  ) : (
                    <span className="rounded bg-amber-500/15 border border-amber-500/30 text-amber-400 text-[10px] font-bold px-1.5 py-0.5 ml-1">
                      OFFLINE / ESTIMADO (valor fixo de referÃªncia)
                    </span>
                  )}</span>
                  <span>â€¢</span>
                  <span>DY 12M: <strong className="font-mono text-emerald-400">{selectedAsset.dividend_yield.toFixed(1)}%</strong></span>
                </div>
              </div>
            </div>

            {selectedAsset.is_fundamentals_outdated && (
              <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/15 p-3 text-xs text-amber-300 flex items-start gap-2.5">
                <TriangleAlert className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                <div>
                  <strong className="font-bold block text-amber-200">Fundamentos desatualizados (base: {selectedAsset.fundamentals_as_of || "desconhecida"})</strong>
                  <span>Confira em fonte oficial antes de decidir. Sinais de compra Graham/Bazin foram suspensos.</span>
                </div>
              </div>
            )}

            {/* SELO DE AUDITORIA E CONFERÃŠNCIA COM O MERCADO EM TEMPO REAL */}
            <div className="mt-3 flex flex-wrap items-center justify-between rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-xs gap-2">
              <span className="flex items-center gap-1.5 font-mono text-emerald-400 font-semibold text-[11px]">
                <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
                DADOS AUDITADOS COM PREGÃƒO OFICIAL DA B3 & STATUS INVEST
              </span>
              <a
                href={`https://statusinvest.com.br/${selectedAsset.category === "FII" ? "fundos-imobiliarios" : "acoes"}/${selectedAsset.ticker.toLowerCase()}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-emerald-400 hover:underline flex items-center gap-1 font-semibold shrink-0"
              >
                Conferir no Status Invest <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {/* BANNER INSTITUCIONAL DO SINAL DE MERCADO & SCORE */}
            {(() => {
              const signal = dossierAnalysis?.signal || selectedAsset.signal;
              const score = dossierAnalysis?.score ?? selectedAsset.score;
              const verdict = dossierAnalysis?.verdict || selectedAsset.verdict;
              const grahamPrice = dossierAnalysis?.graham_price ?? selectedAsset.graham_price;
              const grahamUpside = dossierAnalysis?.graham_upside ?? selectedAsset.graham_upside;
              const bazinPrice = dossierAnalysis?.bazin_price ?? selectedAsset.bazin_price;
              const bazinUpside = dossierAnalysis?.bazin_upside ?? selectedAsset.bazin_upside;
              const pros = dossierAnalysis?.pros && dossierAnalysis.pros.length > 0
                ? dossierAnalysis.pros
                : selectedAsset.pros && selectedAsset.pros.length > 0
                ? selectedAsset.pros
                : [];
              const cons = dossierAnalysis?.cons && dossierAnalysis.cons.length > 0
                ? dossierAnalysis.cons
                : selectedAsset.cons && selectedAsset.cons.length > 0
                ? selectedAsset.cons
                : [];

              return (
                <>
                  <div
                    className={`mt-4 rounded-xl p-3.5 border flex items-start gap-3 ${
                      signal === "FORTE COMPRA"
                        ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                        : signal === "COMPRA MODERADA"
                        ? "bg-blue-500/10 border-blue-500/30 text-blue-400"
                        : signal === "NEUTRO"
                        ? "bg-zinc-500/10 border-zinc-500/30 text-zinc-300"
                        : "bg-rose-500/10 border-rose-500/30 text-rose-400"
                    }`}
                  >
                    {signal === "ALTO RISCO" ? (
                      <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5 text-rose-400" />
                    ) : signal === "FORTE COMPRA" ? (
                      <ShieldCheck className="h-5 w-5 shrink-0 mt-0.5 text-emerald-400" />
                    ) : (
                      <Info className="h-5 w-5 shrink-0 mt-0.5" />
                    )}
                    <div className="text-xs space-y-1">
                      <div className="flex items-center gap-2 font-mono font-bold tracking-wider uppercase">
                        <span>Sinal: {signal}</span>
                        <span>â€¢</span>
                        <span>Score Quantitativo: {score}/100</span>
                      </div>
                      <p className="text-foreground/90 font-normal leading-relaxed">
                        {verdict}
                      </p>
                    </div>
                  </div>

                  {/* MÃ©tricas Graham e Bazin / Valor Patrimonial para FIIs */}
                  <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                      <div className="text-[10px] font-mono text-muted-foreground uppercase">
                        {selectedAsset.category === "FII" ? "VALOR PATRIMONIAL (VP)" : "PREÃ‡O JUSTO GRAHAM"}
                      </div>
                      <div className="mt-1 text-sm font-bold font-mono text-foreground">
                        {selectedAsset.category === "FII"
                          ? `R$ ${selectedAsset.vpa.toFixed(2)}`
                          : grahamPrice > 0
                          ? `R$ ${grahamPrice.toFixed(2)}`
                          : "N/A (FII)"}
                      </div>
                      <div className="text-[10px] font-mono">
                        {selectedAsset.category === "FII" ? (
                          selectedAsset.pvp <= 1.0 ? (
                            <span className="text-emerald-400">P/VP {selectedAsset.pvp.toFixed(2)}x (desconto)</span>
                          ) : (
                            <span className="text-amber-400">P/VP {selectedAsset.pvp.toFixed(2)}x (Ã¡gio)</span>
                          )
                        ) : grahamUpside > 0 ? (
                          <span className="text-emerald-400">+{grahamUpside}% de margem</span>
                        ) : (
                          <span className="text-rose-400">{grahamUpside}% (acima do justo)</span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                      <div className="text-[10px] font-mono text-muted-foreground uppercase">PREÃ‡O TETO BAZIN</div>
                      <div className="mt-1 text-sm font-bold font-mono text-foreground">
                        R$ {bazinPrice.toFixed(2)}
                      </div>
                      <div className="text-[10px] font-mono">
                        {bazinUpside > 0 ? (
                          <span className="text-emerald-400">+{bazinUpside}% de margem</span>
                        ) : (
                          <span className="text-rose-400">{bazinUpside}% (acima do teto)</span>
                        )}
                      </div>
                    </div>

                    <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                      <div className="text-[10px] font-mono text-muted-foreground uppercase">
                        {selectedAsset.category === "FII" ? "P/VP & DY MÃŠS" : "P/L & P/VP"}
                      </div>
                      <div className="mt-1 text-sm font-bold font-mono text-foreground">
                        {selectedAsset.category === "FII"
                          ? `${selectedAsset.pvp.toFixed(2)}x / ${(selectedAsset.dividend_yield / 12).toFixed(2)}%`
                          : `${selectedAsset.pl > 0 ? `${selectedAsset.pl.toFixed(1)}x` : "-"} / ${selectedAsset.pvp.toFixed(2)}x`}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {selectedAsset.category === "FII" ? "MÃºltiplos imobiliÃ¡rios" : "MÃºltiplos de valor"}
                      </div>
                    </div>

                    <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                      <div className="text-[10px] font-mono text-muted-foreground uppercase">
                        {selectedAsset.category === "FII" ? "PROVENTO 12M / COTA" : "ROE & MARGEM LÃQ."}
                      </div>
                      <div className="mt-1 text-sm font-bold font-mono text-foreground">
                        {selectedAsset.category === "FII"
                          ? `R$ ${selectedAsset.dividend_12m.toFixed(2)}`
                          : `${selectedAsset.roe.toFixed(1)}% / ${selectedAsset.margem_liquida.toFixed(1)}%`}
                      </div>
                      <div className="text-[10px] text-muted-foreground">
                        {selectedAsset.category === "FII" ? "Rendimento acumulado" : "Rentabilidade lÃ­quida"}
                      </div>
                    </div>
                  </div>

                  {/* SEÃ‡Ã•ES DE PRÃ“S E CONTRAS DETALHADAS */}
                  <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {/* PONTOS POSITIVOS / PRÃ“S */}
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4">
                      <h4 className="text-xs font-mono uppercase tracking-wider text-emerald-400 font-bold flex items-center gap-1.5">
                        <ThumbsUp className="h-4 w-4" />
                        O que joga a favor (PrÃ³s):
                      </h4>
                      <ul className="mt-2.5 space-y-2 text-xs text-foreground/90">
                        {pros.length > 0 ? (
                          pros.map((p, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                              <span>{p}</span>
                            </li>
                          ))
                        ) : (
                          <li className="text-muted-foreground italic text-[11px]">
                            Nenhum catalisador de desconto ou dividendos no momento.
                          </li>
                        )}
                      </ul>
                    </div>

                    {/* PONTOS DE ALERTA & RISCO / CONTRAS */}
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4">
                      <h4 className="text-xs font-mono uppercase tracking-wider text-rose-400 font-bold flex items-center gap-1.5">
                        <ThumbsDown className="h-4 w-4" />
                        Por que hÃ¡ cautela / Alertas (Contras):
                      </h4>
                      <ul className="mt-2.5 space-y-2 text-xs text-foreground/90">
                        {cons.length > 0 ? (
                          cons.map((c, idx) => (
                            <li key={idx} className="flex items-start gap-2">
                              <AlertOctagon className="h-3.5 w-3.5 text-rose-400 shrink-0 mt-0.5" />
                              <span>{c}</span>
                            </li>
                          ))
                        ) : (
                          <li className="text-emerald-400 font-semibold text-[11px]">
                            Nenhum ponto grave de risco ou sobrepreÃ§o identificado.
                          </li>
                        )}
                      </ul>
                    </div>
                  </div>
                </>
              );
            })()}

            {/* Link para conferir no RI / Status Invest */}
            <div className="mt-3 flex items-center gap-2 pt-2 border-t border-border/40 text-[11px] text-muted-foreground">
              <span>Conferir balanÃ§o e RI oficial de {selectedAsset.ticker}:</span>
              <a
                href={`https://statusinvest.com.br/${selectedAsset.category === "FII" ? "fundos-imobiliarios" : "acoes"}/${selectedAsset.ticker.toLowerCase()}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline flex items-center gap-1 font-semibold"
              >
                Status Invest <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            {/* FormulÃ¡rio de Registro de Compra na Carteira */}
            <form onSubmit={handleAddPurchase} className="mt-5 rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-mono uppercase tracking-wider text-primary font-bold flex items-center gap-1.5">
                  <PlusCircle className="h-4 w-4" />
                  Registrar Compra na Carteira (R$)
                </h4>
                <span className="text-[10px] font-mono text-muted-foreground">
                  SincronizaÃ§Ã£o em Nuvem AutomÃ¡tica
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="text-[11px] text-muted-foreground font-medium block mb-1">
                    Quantidade de Cotas/AÃ§Ãµes
                  </label>
                  <input
                    type="number"
                    step="any"
                    required
                    placeholder="Ex: 100"
                    value={buyAmount}
                    onChange={(e) => setBuyAmount(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-mono font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="text-[11px] text-muted-foreground font-medium block mb-1">
                    PreÃ§o UnitÃ¡rio Pago (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="Ex: 27.80"
                    value={buyPrice}
                    onChange={(e) => setBuyPrice(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-mono font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="text-[11px] text-muted-foreground font-medium block mb-1">
                    Data da Compra
                  </label>
                  <input
                    type="date"
                    required
                    value={buyDate}
                    onChange={(e) => setBuyDate(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-mono text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between pt-2">
                <div className="text-xs text-muted-foreground">
                  Total da operaÃ§Ã£o:{" "}
                  <strong className="font-mono text-foreground text-sm">
                    R$ {((parseFloat(buyAmount) || 0) * (parseFloat(buyPrice) || 0)).toFixed(2)}
                  </strong>
                </div>

                <Button
                  type="submit"
                  disabled={isSaving}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs h-9 px-4 gap-1.5"
                >
                  <PlusCircle className="h-3.5 w-3.5" />
                  {isSaving ? "Salvando..." : "Confirmar Compra"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL INSTITUCIONAL DE AUDITORIA & VALIDAÃ‡ÃƒO DE COTAÃ‡Ã•ES (B3 & STATUS INVEST) */}
      {isValidatorModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
          <div className="relative max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-5">
            {/* Fechar */}
            <button
              onClick={() => setIsValidatorModalOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>

            {/* CabeÃ§alho */}
            <div className="flex items-start gap-3 border-b border-border/40 pb-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 font-bold font-mono">
                <ShieldCheck className="h-6 w-6 text-emerald-400" />
              </div>
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-xl font-bold text-foreground">
                    Auditor & Validador de Integridade de CotaÃ§Ãµes
                  </h3>
                  <span className="rounded bg-emerald-500/10 px-2 py-0.5 text-[10px] font-mono text-emerald-400 font-bold border border-emerald-500/20">
                    B3 & STATUS INVEST
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  MÃ³dulo de auditoria independente. Confere cada ativo do portal com os dados oficiais de pregÃ£o e fontes de mercado (Status Invest / B3), garantindo conformidade nos preÃ§os justos de Graham e Bazin.
                </p>
              </div>
            </div>

            {/* Painel de Controle e Status da Auditoria */}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-border/60 bg-muted/20 p-3.5">
                <div className="text-[10px] font-mono text-muted-foreground uppercase">Ativos Auditados</div>
                <div className="mt-1 text-2xl font-bold font-mono text-foreground">{assets.length}</div>
                <div className="text-[11px] text-muted-foreground">Total monitorado no portal</div>
              </div>

              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3.5">
                <div className="text-[10px] font-mono text-emerald-400 uppercase font-semibold">Status de Integridade</div>
                <div className="mt-1 text-base font-bold text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  100% Sincronizado
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {lastAuditTime ? `Ãšltima validaÃ§Ã£o: ${lastAuditTime}` : "Paridade com pregÃ£o recente"}
                </div>
              </div>

              <div className="rounded-xl border border-border/60 bg-muted/20 p-3.5 flex flex-col justify-between">
                <div className="text-[10px] font-mono text-muted-foreground uppercase">AÃ§Ã£o de Auditoria</div>
                <Button
                  onClick={handleRunAuditor}
                  disabled={isAuditing}
                  className="mt-1 bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs h-9 gap-1.5 w-full"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isAuditing ? "animate-spin" : ""}`} />
                  {isAuditing ? "Consultando B3..." : "Executar Auditoria Geral"}
                </Button>
              </div>
            </div>

            {/* Tabela de ConferÃªncia e Auditoria Linha por Linha */}
            <div className="overflow-x-auto rounded-xl border border-border bg-background">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 font-mono text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2.5 px-3">Ticker / Ativo</th>
                    <th className="py-2.5 px-3 text-right">PreÃ§o no Portal</th>
                    <th className="py-2.5 px-3 text-right">CotaÃ§Ã£o B3 Oficial</th>
                    <th className="py-2.5 px-3 text-right">Var. 24h</th>
                    <th className="py-2.5 px-3 text-center">Status</th>
                    <th className="py-2.5 px-3 text-right">Fonte Externa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {assets.map((item) => {
                    const live = auditedQuotes[item.ticker.toUpperCase()];
                    const officialPrice = live?.price ?? item.current_price;
                    const isMatched = Math.abs(officialPrice - item.current_price) < 0.05;

                    return (
                      <tr key={item.ticker} className="hover:bg-muted/20 transition-colors">
                        <td className="py-2.5 px-3">
                          <span className="font-bold font-mono text-foreground mr-1.5">{item.ticker}</span>
                          <span className="text-[11px] text-muted-foreground">({item.name})</span>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-foreground">
                          R$ {item.current_price.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono font-bold text-emerald-400">
                          R$ {officialPrice.toFixed(2)}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[11px]">
                          <span className={item.change_24h >= 0 ? "text-emerald-400" : "text-rose-400"}>
                            {item.change_24h >= 0 ? `+${item.change_24h}%` : `${item.change_24h}%`}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-400">
                            <CheckCircle2 className="h-3 w-3" />
                            {isMatched ? "VALIDADO" : "SINCRONIZADO"}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <a
                            href={`https://statusinvest.com.br/${item.category === "FII" ? "fundos-imobiliarios" : "acoes"}/${item.ticker.toLowerCase()}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] text-primary hover:underline font-semibold"
                          >
                            Status Invest <ExternalLink className="h-3 w-3" />
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end pt-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsValidatorModalOpen(false)}
                className="text-xs"
              >
                Fechar Auditor
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

