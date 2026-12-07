import { InvestmentDisclaimerBanner } from "@/components/InvestmentDisclaimerBanner";
import { normalizeBuyPriceUsd } from "@/lib/portfolio-math";
import { useLiveCryptoPrices } from "@/lib/live-prices";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  Wallet,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Flame,
  ShieldCheck,
  PlusCircle,
  Trash2,
  Pencil,
  X,
  DollarSign,
  PieChart,
  ArrowUpRight,
  ArrowDownRight,
  Layers,
  ExternalLink,
  Landmark,
  Radar,
  ShieldAlert,
  Building2,
  Coins,
  BarChart3,
  Filter,
} from "lucide-react";
import {
  fmtUsd,
  fmtPct,
  useUserCurrency,
  USD_TO_BRL_RATE,
  getUsdToBrlRate,
  getCoinGeckoUrl,
  getStoredPortfolio,
  saveStoredPortfolio,
  syncPortfolioWithCloud,
  forceRepairPortfolioCloud,
  migratePortfolioLegacy,
  type PortfolioPosition,
} from "@/lib/data";
import { calculateAssetScore } from "@/lib/scoring";
import { getAllB3AssetsMap, B3Stock } from "@/lib/b3";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/relatorios")({
  component: CarteiraTermometroPage,
});

export { getStoredPortfolio, saveStoredPortfolio, type PortfolioPosition };

function CarteiraTermometroPage() {
  const [positions, setPositions] = useState<PortfolioPosition[]>([]);
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | "ACAO" | "FII" | "CRIPTO">("ALL");
  const userCur = useUserCurrency();
  const rate = getUsdToBrlRate();
  const [isRepairing, setIsRepairing] = useState(false);

  useEffect(() => {
    syncPortfolioWithCloud().then((items) => setPositions(items));
  }, []);

  // Repara dados legados corrompidos na nuvem e atualiza a tela
  const handleRepairPortfolio = async () => {
    setIsRepairing(true);
    try {
      const { repaired, changesMade } = migratePortfolioLegacy(positions);
      await forceRepairPortfolioCloud(repaired);
      setPositions(repaired);
      if (changesMade) {
        toast.success(`Carteira reparada com sucesso! ${repaired.length} posição(ões) sanitizadas e salvas na nuvem.`);
      } else {
        toast.info("Carteira já está consistente — nenhum ajuste necessário.");
      }
    } catch {
      toast.error("Falha ao reparar carteira. Tente novamente.");
    } finally {
      setIsRepairing(false);
    }
  };

  // Busca cotações de Cripto ao vivo via CoinGecko (direto do browser, sem sync manual)
  const { data: liveMap } = useLiveCryptoPrices();

  // Mapa com a cotação mais recente de cada ativo de cripto (por assetId)
  // Indexa liveMap (por símbolo) → resolve por assetId usando posições da carteira
  const latestMarket = useMemo(() => {
    const map = new Map<string, any>();
    if (!liveMap) return map;
    // Para cada posição de cripto, tenta encontrar o preço ao vivo pelo símbolo
    positions.forEach((p) => {
      if (p.marketCategory === "CRIPTO" && p.symbol) {
        const sym = p.symbol.toUpperCase();
        const live = liveMap.get(sym);
        if (live && p.assetId) {
          map.set(p.assetId, {
            asset_id: p.assetId,
            price_usd: live.price_usd,
            market_cap: live.market_cap,
            volume_24h: live.volume_24h,
            price_change_24h: live.price_change_24h,
            observed_at: live.observed_at,
          });
        }
      }
    });
    return map;
  }, [liveMap, positions]);

  // Mapeamento de todos os ativos da B3 (painel + universo de ações e FIIs)
  const b3AssetsMap = useMemo(() => {
    try {
      return getAllB3AssetsMap();
    } catch {
      return new Map<string, B3Stock>();
    }
  }, []);

  const removePosition = (id: string) => {
    const next = positions.filter((p) => p.id !== id);
    setPositions(next);
    saveStoredPortfolio(next);
  };

  // Estado e métodos para Edição da Compra com suporte a Real R$ e Dólar $
  const [editingPosition, setEditingPosition] = useState<PortfolioPosition | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editCurrency, setEditCurrency] = useState<"BRL" | "USD">("BRL");
  const [editAmount, setEditAmount] = useState<string>("");
  const [editBuyPrice, setEditBuyPrice] = useState<string>("");
  const [editBoughtAt, setEditBoughtAt] = useState<string>("");
  const [editMarketCategory, setEditMarketCategory] = useState<"ACAO" | "FII" | "CRIPTO">("CRIPTO");

  const startEdit = (pos: PortfolioPosition, idx?: number) => {
    setEditingPosition(pos);
    setEditingIndex(typeof idx === "number" ? idx : null);
    setEditAmount(pos.amount ? String(pos.amount) : "");

    // Detecta o mercado do ativo para pré-preencher o seletor
    const symUp = pos.symbol?.toUpperCase() || "";
    const isClearlyCripto =
      !pos.id?.startsWith("b3_") &&
      !pos.marketCategory?.startsWith("A") &&
      !pos.marketCategory?.startsWith("F") &&
      pos.buyCurrency !== "BRL" &&
      !b3AssetsMap.has(symUp);

    const detectedCategory: "ACAO" | "FII" | "CRIPTO" =
      pos.marketCategory === "ACAO" ? "ACAO"
      : pos.marketCategory === "FII" ? "FII"
      : pos.marketCategory === "CRIPTO" ? "CRIPTO"
      : pos.id?.startsWith("b3_fii_") || b3AssetsMap.get(symUp)?.category === "FII" ? "FII"
      : pos.id?.startsWith("b3_") || b3AssetsMap.has(symUp) ? "ACAO"
      : isClearlyCripto ? "CRIPTO"
      : pos.buyCurrency === "BRL" && !b3AssetsMap.has(symUp) ? "CRIPTO"
      : "CRIPTO";

    setEditMarketCategory(detectedCategory);

    // Normalização segura do preço pago
    // Regra única: compras em BRL guardam o preço em reais; USD guardam em dólares.
    const stored = Number(pos.buyPriceUsd) || 0;

    // Define a moeda padrão com base na categoria
    const defaultCur: "BRL" | "USD" = detectedCategory !== "CRIPTO" ? "BRL" : (pos.buyCurrency || "USD") as "BRL" | "USD";
    setEditCurrency(defaultCur);
    if (defaultCur === "BRL") {
      // Se já estava em BRL, o valor armazenado é o próprio valor em reais.
      // Se estava em USD, converte para BRL multiplicando pelo rate.
      const brl = pos.buyCurrency === "BRL" ? stored : (rate > 0 ? stored * rate : stored);
      setEditBuyPrice(brl > 0 ? String(Number(brl.toFixed(2))) : "");
    } else {
      // Se estava em BRL, converte para USD dividindo pelo rate.
      // Se estava em USD, o valor armazenado é o próprio valor em dólares.
      const usd = pos.buyCurrency === "BRL" ? (rate > 0 ? stored / rate : 0) : stored;
      setEditBuyPrice(usd > 0 ? usd.toFixed(6).replace(/\.?0+$/, "") : "");
    }
    const cleanDate = pos.boughtAt || pos.date
      ? String(pos.boughtAt || pos.date).slice(0, 10)
      : new Date().toISOString().slice(0, 10);
    setEditBoughtAt(cleanDate);
  };

  const handleToggleEditCurrency = (newC: "BRL" | "USD") => {
    if (newC === editCurrency) return;
    const p = parseFloat(editBuyPrice);
    if (!isNaN(p) && p > 0) {
      if (newC === "BRL") {
        setEditBuyPrice((p * rate).toFixed(2));
      } else {
        setEditBuyPrice((p / rate).toFixed(2));
      }
    }
    setEditCurrency(newC);
  };

  const saveEdit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!editingPosition && editingIndex === null) return;
    const amountNum = parseFloat(editAmount);
    const priceNum = parseFloat(editBuyPrice);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast.error("Por favor, informe uma quantidade válida maior que zero.");
      return;
    }
    if (isNaN(priceNum) || priceNum <= 0) {
      toast.error("Por favor, informe um preço de compra válido maior que zero.");
      return;
    }

    // Guarda na moeda informada (BRL em reais) — a conversão ocorre só na leitura.
    const finalPriceUsd = priceNum;

    // Define o ID correto do ativo com base na categoria escolhida
    // Garante que a re-classificação do mercado seja salva junto com o registro
    const next = positions.map((p, idx) => {
      const isTarget = (editingPosition?.id && p.id === editingPosition.id) || (editingIndex !== null && idx === editingIndex);
      if (isTarget) {
        // Atualiza o id prefix e buyCurrency para refletir a categoria corrigida
        // Mantém o mesmo id para não duplicar a compra na nuvem.
        const newId = p.id;
        return {
          ...p,
          id: newId,
          amount: amountNum,
          buyPriceUsd: finalPriceUsd,
          buyCurrency: editCurrency,
          marketCategory: editMarketCategory,
          boughtAt: editBoughtAt || p.boughtAt || new Date().toISOString().slice(0, 10),
          date: editBoughtAt || p.date || new Date().toISOString().slice(0, 10),
        };
      }
      return p;
    });

    setPositions(next);
    saveStoredPortfolio(next);
    setEditingPosition(null);
    setEditingIndex(null);
    toast.success(`Compra de ${editingPosition?.symbol || "ativo"} atualizada com sucesso!`);
  };

  // Cálculos consolidados da carteira (Multi-Mercado: B3 Ações + B3 FIIs + Cripto)
  const summary = useMemo(() => {
    let totalInvested = 0;
    let totalCurrentValue = 0;

    let criptoInvested = 0;
    let criptoCurrentValue = 0;
    let criptoCount = 0;

    let acoesInvested = 0;
    let acoesCurrentValue = 0;
    let acoesCount = 0;
    let acoesWeightedDySum = 0;

    let fiisInvested = 0;
    let fiisCurrentValue = 0;
    let fiisCount = 0;
    let fiisWeightedDySum = 0;

    const rows = positions.map((p, pIdx) => {
      const symUpper = p.symbol ? p.symbol.toUpperCase() : "";
      const b3Asset = b3AssetsMap.get(symUpper) || b3AssetsMap.get(p.assetId?.toUpperCase());

      // ─────────────────────────────────────────────────────────────────
      // CLASSIFICAÇÃO DO MERCADO DO ATIVO — Prioridades (ordem decrescente):
      //   1. Campo explícito salvo pelo usuário (p.marketCategory)
      //   2. Prefixo do ID (b3_ → B3; cripto_ → CRIPTO)
      //   3. Encontrado no catálogo B3 (b3AssetsMap)
      //   4. Fallback: se buyCurrency for BRL + não for símbolo cripto → B3
      // ─────────────────────────────────────────────────────────────────
      let marketCategory: "ACAO" | "FII" | "CRIPTO";

      if (p.marketCategory === "ACAO" || p.marketCategory === "FII" || p.marketCategory === "CRIPTO") {
        // 1. Usuário definiu explicitamente via modal de edição
        marketCategory = p.marketCategory;
      } else if (p.id?.startsWith("b3_fii_")) {
        marketCategory = "FII";
      } else if (p.id?.startsWith("b3_")) {
        // Verifica se é FII pelo ticker (termina em 11) ou pelo catálogo
        marketCategory =
          b3Asset?.category === "FII" ||
          symUpper.endsWith("11") ||
          (p.name ? /fii|fundo imob/i.test(p.name) : false)
            ? "FII"
            : "ACAO";
      } else if (b3Asset) {
        // 3. Encontrado no catálogo B3 pelo ticker
        marketCategory = b3Asset.category === "FII" ? "FII" : "ACAO";
      } else if (p.id?.startsWith("cripto_")) {
        marketCategory = "CRIPTO";
      } else {
        // 4. Fallback: BRL sem ser B3 → ainda cripto (Nubank também vende cripto em BRL!)
        // Usamos buyCurrency === "BRL" APENAS quando o ID começa com b3_ (já tratado acima)
        // Qualquer outro ativo que não foi encontrado no catálogo B3 é CRIPTO por padrão
        marketCategory = "CRIPTO";
      }

      const isB3 = marketCategory === "ACAO" || marketCategory === "FII";

      // Normalização do preço de compra para USD base:
      // - Ativos B3: sempre salvos em BRL cru → dividir pelo rate para normalizar para USD
      // - Cripto comprada no Nubank em BRL: o buyPriceUsd também vem em BRL → dividir pelo rate
      //   (apenas se buyCurrency === "BRL"; se buyCurrency for USD, já está normalizado)
      const normalizedBuyPriceUsd = normalizeBuyPriceUsd(p, rate);

      // Preço atual de mercado
      let currentPriceUsd = normalizedBuyPriceUsd;
      let isFallbackPrice = false;
      if (isB3) {
        if (b3Asset && b3Asset.current_price > 0) {
          currentPriceUsd = b3Asset.current_price / rate;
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

      const invested = p.amount * normalizedBuyPriceUsd;
      const currentValue = p.amount * currentPriceUsd;
      const pnlUsd = currentValue - invested;
      const pnlPct = invested > 0 ? (pnlUsd / invested) * 100 : 0;

      totalInvested += invested;
      totalCurrentValue += currentValue;

      // Segregação por classes de ativos
      if (marketCategory === "CRIPTO") {
        criptoInvested += invested;
        criptoCurrentValue += currentValue;
        criptoCount += 1;
      } else if (marketCategory === "ACAO") {
        acoesInvested += invested;
        acoesCurrentValue += currentValue;
        acoesCount += 1;
        if (b3Asset?.dividend_yield) {
          acoesWeightedDySum += b3Asset.dividend_yield * currentValue;
        }
      } else if (marketCategory === "FII") {
        fiisInvested += invested;
        fiisCurrentValue += currentValue;
        fiisCount += 1;
        if (b3Asset?.dividend_yield) {
          fiisWeightedDySum += b3Asset.dividend_yield * currentValue;
        }
      }

      // TERMÔMETRO ESTRATÉGICO
      let thermometer: {
        signal: string;
        action: string;
        badgeClass: string;
        tip: string;
      };

      if (isB3 && b3Asset) {
        // Lógica do Termômetro para Ativos da B3 (Ações e FIIs)
        if (b3Asset.is_fundamentals_outdated) {
          thermometer = {
            signal: "FUNDAMENTOS DESATUALIZADOS",
            action: "⚠️ CAUTELA / VERIFICAR BALANÇO",
            badgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/30",
            tip: b3Asset.fundamentals_warning || `Fundamentos desatualizados (base: ${b3Asset.fundamentals_as_of || "desconhecida"}). Confira em fonte oficial antes de decidir.`,
          };
        } else if (b3Asset.signal === "FORTE COMPRA") {
          thermometer = {
            signal: "OPORTUNIDADE DE OURO B3",
            action: "🟢 COMPRA FORTE (DESCONTO)",
            badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
            tip: `Ação abaixo do Preço Justo de Graham (R$ ${bazinUpsideText(b3Asset)}) e Preço Teto Bazin com excelentes dividendos.`,
          };
        } else if (b3Asset.signal === "COMPRA MODERADA") {
          thermometer = {
            signal: "COMPRA MODERADA",
            action: "🟡 COMPRA FRACIONADA",
            badgeClass: "bg-blue-500/20 text-blue-300 border-blue-500/30",
            tip: "Empresa de qualidade com fundamentos sólidos, negociando próxima ao preço justo.",
          };
        } else if (b3Asset.signal === "ALTO RISCO") {
          thermometer = {
            signal: "ALTO RISCO / ESTICADA",
            action: "🔴 PREÇO ESTICADO / CUIDADO",
            badgeClass: "bg-rose-500/20 text-rose-300 border-rose-500/30",
            tip: b3Asset.verdict || "Ação negociando acima do Preço Justo de Graham ou com dividendos abaixo do corte de 6%.",
          };
        } else {
          thermometer = {
            signal: "NEUTRO / MANTER",
            action: "🟡 MANTER POSIÇÃO",
            badgeClass: "bg-zinc-500/20 text-zinc-300 border-zinc-500/30",
            tip: "Fundamentos equilibrados sem margem de segurança expressiva no momento.",
          };
        }
      } else {
        // Lógica do Termômetro para Criptoativos
        const m = latestMarket.get(p.assetId);
        const score = calculateAssetScore({
          name: p.name,
          symbol: p.symbol,
          marketCapUsd: m ? Number(m.market_cap) : null,
          volume24hUsd: m ? Number(m.volume_24h) : null,
        });

        if (score.totalScore >= 78) {
          if (pnlPct <= -10) {
            thermometer = {
              signal: "OPORTUNIDADE DE OURO",
              action: "🟢 ACUMULAR MAIS (DCA)",
              badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
              tip: "Ativo de nota máxima com desconto no mercado. Excelente momento para acumulação.",
            };
          } else {
            thermometer = {
              signal: "FUNDAMENTO SÓLIDO",
              action: "🟢 MANTER & ACUMULAR",
              badgeClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
              tip: "Ativo de alta qualidade e no radar de acumulação e manutenção permanente.",
            };
          }
        } else if (score.totalScore >= 50) {
          thermometer = {
            signal: "NEUTRO / LATERAL",
            action: "🟡 OBSERVAR",
            badgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/30",
            tip: "Fundamentos estáveis sem grande catalisador no momento.",
          };
        } else {
          thermometer = {
            signal: "ALERTA DE RUÍNA",
            action: "🔴 STOP LOSS / SAÍDA",
            badgeClass: "bg-red-500/20 text-red-300 border-red-500/30",
            tip: "Atenção: Os fundamentos deste ativo são frágeis. Avalie reduzir exposição.",
          };
        }
      }

      return {
        ...p,
        _idx: pIdx,
        isB3,
        isFallbackPrice,
        marketCategory,
        b3Asset,
        currentPrice: currentPriceUsd,
        invested,
        currentValue,
        pnlUsd,
        pnlPct,
        thermometer,
      };
    });

    const totalPnlUsd = totalCurrentValue - totalInvested;
    const totalPnlPct = totalInvested > 0 ? (totalPnlUsd / totalInvested) * 100 : 0;

    const criptoPnlUsd = criptoCurrentValue - criptoInvested;
    const criptoPnlPct = criptoInvested > 0 ? (criptoPnlUsd / criptoInvested) * 100 : 0;
    const criptoShare = totalCurrentValue > 0 ? (criptoCurrentValue / totalCurrentValue) * 100 : 0;

    const acoesPnlUsd = acoesCurrentValue - acoesInvested;
    const acoesPnlPct = acoesInvested > 0 ? (acoesPnlUsd / acoesInvested) * 100 : 0;
    const acoesShare = totalCurrentValue > 0 ? (acoesCurrentValue / totalCurrentValue) * 100 : 0;
    const acoesAvgDy = acoesCurrentValue > 0 ? acoesWeightedDySum / acoesCurrentValue : 0;

    const fiisPnlUsd = fiisCurrentValue - fiisInvested;
    const fiisPnlPct = fiisInvested > 0 ? (fiisPnlUsd / fiisInvested) * 100 : 0;
    const fiisShare = totalCurrentValue > 0 ? (fiisCurrentValue / totalCurrentValue) * 100 : 0;
    const fiisAvgDy = fiisCurrentValue > 0 ? fiisWeightedDySum / fiisCurrentValue : 0;

    return {
      rows,
      totalInvested,
      totalCurrentValue,
      totalPnlUsd,
      totalPnlPct,
      cripto: {
        invested: criptoInvested,
        currentValue: criptoCurrentValue,
        pnlUsd: criptoPnlUsd,
        pnlPct: criptoPnlPct,
        count: criptoCount,
        sharePct: criptoShare,
      },
      acoes: {
        invested: acoesInvested,
        currentValue: acoesCurrentValue,
        pnlUsd: acoesPnlUsd,
        pnlPct: acoesPnlPct,
        count: acoesCount,
        sharePct: acoesShare,
        avgDy: acoesAvgDy,
      },
      fiis: {
        invested: fiisInvested,
        currentValue: fiisCurrentValue,
        pnlUsd: fiisPnlUsd,
        pnlPct: fiisPnlPct,
        count: fiisCount,
        sharePct: fiisShare,
        avgDy: fiisAvgDy,
      },
    };
  }, [positions, latestMarket, b3AssetsMap, rate]);

  // Filtro dinâmico das linhas da tabela
  const displayedRows = useMemo(() => {
    if (categoryFilter === "ALL") return summary.rows;
    return summary.rows.filter((r) => r.marketCategory === categoryFilter);
  }, [summary.rows, categoryFilter]);

  function bazinUpsideText(asset: B3Stock): string {
    return asset.graham_price > 0 ? asset.graham_price.toFixed(2) : asset.current_price.toFixed(2);
  }

  return (
    <div className="space-y-6">
      <InvestmentDisclaimerBanner />
      {/* HEADER INSTITUCIONAL COM OS DOIS BOTÕES DE COMPRA DEDICADOS */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border/40 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Wallet className="h-4 w-4" />
            </span>
            <span className="text-xs font-mono tracking-widest text-emerald-400 uppercase font-semibold">
              Gestão de Patrimônio Multi-Mercado
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-white sm:text-3xl">
            Minha Carteira & Termômetro Estratégico
          </h1>
          <p className="mt-1 text-xs text-neutral-400 sm:text-sm">
            Rastreamento de rentabilidade real com recomendações táticas calculadas pelo algoritmo institucional.
          </p>
        </div>

        {/* BOTÕES DEDICADOS: UM PARA B3 E OUTRO PARA CRIPTO */}
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            to="/b3"
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-xs font-bold text-white transition shadow-sm"
          >
            <Landmark className="h-4 w-4" />
            + Comprar Ações / FIIs (B3)
          </Link>

          <Link
            to="/ativos"
            className="inline-flex items-center gap-2 rounded-xl bg-primary hover:bg-primary/90 px-4 py-2.5 text-xs font-bold text-white transition shadow-sm"
          >
            <Radar className="h-4 w-4" />
            + Comprar Cripto (Radar)
          </Link>

          {positions.length > 0 && (
            <button
              onClick={handleRepairPortfolio}
              disabled={isRepairing}
              title="Detecta e corrige automaticamente duplicatas, moedas e categorias incorretas na sua carteira"
              className="inline-flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 px-4 py-2.5 text-xs font-bold text-amber-300 transition disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              {isRepairing ? "Reparando..." : "🔧 Reparar Carteira"}
            </button>
          )}
        </div>
      </header>

      {/* 1. PAINEL CONSOLIDADO: PATRIMÔNIO TOTAL E ALOCAÇÃO VISUAL */}
      <div className="rounded-2xl border border-neutral-800 bg-gradient-to-br from-neutral-900/90 via-neutral-900/50 to-neutral-950 p-5 shadow-lg space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-neutral-800/80 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <PieChart className="h-3.5 w-3.5" />
              </span>
              <span className="text-xs font-mono uppercase font-bold tracking-wider text-neutral-400">
                Patrimônio Geral Consolidado
              </span>
              <span className="rounded-full bg-neutral-800 px-2 py-0.5 text-[10px] font-mono text-neutral-300">
                {positions.length} posição(ões)
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-3 pt-1">
              <span className="text-3xl sm:text-4xl font-extrabold font-mono text-white tracking-tight">
                {fmtUsd(summary.totalCurrentValue)}
              </span>
              <div
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold font-mono border ${
                  summary.totalPnlUsd >= 0
                    ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/25"
                    : "bg-red-500/10 text-red-400 border-red-500/25"
                }`}
              >
                {summary.totalPnlUsd >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}
                {summary.totalPnlPct >= 0 ? "+" : ""}
                {summary.totalPnlPct.toFixed(2)}% ({fmtUsd(summary.totalPnlUsd)})
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-2 gap-3 sm:gap-6 bg-neutral-950/60 rounded-xl p-3 border border-neutral-800/60 font-mono">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-neutral-400 block">Total Investido</span>
              <span className="text-base sm:text-lg font-bold text-neutral-200">
                {fmtUsd(summary.totalInvested)}
              </span>
            </div>
            <div>
              <span className="text-[11px] uppercase tracking-wider text-neutral-400 block">Retorno Líquido</span>
              <span
                className={`text-base sm:text-lg font-bold ${
                  summary.totalPnlUsd >= 0 ? "text-emerald-400" : "text-red-400"
                }`}
              >
                {fmtUsd(summary.totalPnlUsd)}
              </span>
            </div>
          </div>
        </div>

        {/* BARRA DE DISTRIBUIÇÃO E ALOCAÇÃO DE CAPITAL */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-mono text-neutral-400">
            <span className="flex items-center gap-1.5 text-neutral-300 font-semibold">
              <BarChart3 className="h-3.5 w-3.5 text-emerald-400" />
              Distribuição da Carteira por Mercados:
            </span>
            <span>
              {summary.totalCurrentValue > 0
                ? "Baseado no valor atual a mercado"
                : "Aguardando aportes para cálculo percentual"}
            </span>
          </div>

          {/* Barra segmentada */}
          <div className="h-2.5 w-full rounded-full bg-neutral-800 overflow-hidden flex">
            {summary.acoes.sharePct > 0 && (
              <div
                style={{ width: `${summary.acoes.sharePct}%` }}
                className="bg-emerald-500 h-full transition-all duration-500"
                title={`Ações B3: ${summary.acoes.sharePct.toFixed(1)}%`}
              />
            )}
            {summary.fiis.sharePct > 0 && (
              <div
                style={{ width: `${summary.fiis.sharePct}%` }}
                className="bg-amber-400 h-full transition-all duration-500"
                title={`FIIs B3: ${summary.fiis.sharePct.toFixed(1)}%`}
              />
            )}
            {summary.cripto.sharePct > 0 && (
              <div
                style={{ width: `${summary.cripto.sharePct}%` }}
                className="bg-primary h-full transition-all duration-500"
                title={`Cripto: ${summary.cripto.sharePct.toFixed(1)}%`}
              />
            )}
          </div>

          {/* Legenda dos percentuais */}
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs font-mono">
            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              <span className="text-neutral-300 font-semibold">Ações B3:</span>
              <span className="text-emerald-400 font-bold">{summary.acoes.sharePct.toFixed(1)}%</span>
              <span className="text-neutral-500">({fmtUsd(summary.acoes.currentValue)})</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              <span className="text-neutral-300 font-semibold">FIIs B3:</span>
              <span className="text-amber-400 font-bold">{summary.fiis.sharePct.toFixed(1)}%</span>
              <span className="text-neutral-500">({fmtUsd(summary.fiis.currentValue)})</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full bg-primary" />
              <span className="text-neutral-300 font-semibold">Cripto:</span>
              <span className="text-primary font-bold">{summary.cripto.sharePct.toFixed(1)}%</span>
              <span className="text-neutral-500">({fmtUsd(summary.cripto.currentValue)})</span>
            </div>
          </div>
        </div>
      </div>

      {/* 1.5 DESTAQUE CONSOLIDADO: B3 (AÇÕES + FIIS) VS. CRIPTO */}
      {(() => {
        const b3Invested = summary.acoes.invested + summary.fiis.invested;
        const b3Current = summary.acoes.currentValue + summary.fiis.currentValue;
        const b3Pnl = b3Current - b3Invested;
        const b3PnlPct = b3Invested > 0 ? (b3Pnl / b3Invested) * 100 : 0;
        const b3Share = summary.acoes.sharePct + summary.fiis.sharePct;
        const b3Rows = summary.rows.filter((r) => r.marketCategory === "ACAO" || r.marketCategory === "FII");
        const criptoRows = summary.rows.filter((r) => r.marketCategory === "CRIPTO");

        const formatDual = (usdVal: number) => {
          const brlVal = usdVal * rate;
          return `R$ ${brlVal.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} / $ ${usdVal.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
        };

        const blocks = [
          {
            key: "B3",
            title: "Total Investido na B3",
            subtitle: "Ações + Fundos Imobiliários (FIIs)",
            invested: b3Invested,
            current: b3Current,
            pnl: b3Pnl,
            pnlPct: b3PnlPct,
            share: b3Share,
            rows: b3Rows,
            borderClass: "border-emerald-500/35",
            accentClass: "text-emerald-400",
            badgeClass: "bg-emerald-500/15 border-emerald-500/30 text-emerald-300",
            filterTarget: "ACAO" as const,
          },
          {
            key: "CRIPTO",
            title: "Total Investido em Cripto",
            subtitle: "Ativos Digitais & Web3",
            invested: summary.cripto.invested,
            current: summary.cripto.currentValue,
            pnl: summary.cripto.pnlUsd,
            pnlPct: summary.cripto.pnlPct,
            share: summary.cripto.sharePct,
            rows: criptoRows,
            borderClass: "border-primary/35",
            accentClass: "text-primary",
            badgeClass: "bg-primary/15 border-primary/30 text-primary",
            filterTarget: "CRIPTO" as const,
          },
        ];

        return (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {blocks.map((b) => (
              <div key={b.key} className={`rounded-2xl border ${b.borderClass} bg-neutral-900/80 p-5 space-y-4 shadow-md`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className={`text-base font-bold ${b.accentClass}`}>{b.title}</h2>
                    <p className="text-[11px] text-neutral-400 font-mono">{b.subtitle}</p>
                  </div>
                  <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-mono font-bold ${b.badgeClass}`}>
                    {b.share.toFixed(1)}% da carteira
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl bg-neutral-950/60 border border-neutral-800/70 p-3 font-mono">
                  <div>
                    <span className="text-[10px] uppercase text-neutral-400 block">Investido</span>
                    <span className="text-xs font-bold text-neutral-200">{formatDual(b.invested)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase text-neutral-400 block">Valor Atual</span>
                    <span className="text-xs font-bold text-white">{formatDual(b.current)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase text-neutral-400 block">Lucro / Prejuízo</span>
                    <span className={`text-xs font-bold ${b.pnl >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                      {b.pnl >= 0 ? "+" : ""}{b.pnlPct.toFixed(2)}% ({formatDual(b.pnl)})
                    </span>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400">
                    <span>Ativos ({b.rows.length})</span>
                    {b.rows.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCategoryFilter(b.filterTarget)}
                        className={`hover:underline ${b.accentClass}`}
                      >
                        Filtrar na tabela
                      </button>
                    )}
                  </div>
                  {b.rows.length === 0 ? (
                    <p className="text-xs text-neutral-500 italic py-1">Nenhum ativo registrado nesta classe ainda.</p>
                  ) : (
                    <div className="max-h-40 overflow-y-auto space-y-1 pr-1">
                      {b.rows.map((r) => (
                        <div key={r.id} className="flex items-center justify-between rounded-lg bg-neutral-950/50 border border-neutral-800/50 px-2.5 py-1.5 text-xs font-mono">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-bold text-white">{r.symbol}</span>
                            <span className="text-[10px] text-neutral-400 truncate">{r.amount} un.</span>
                          </div>
                          <div className="flex items-center gap-2.5 shrink-0">
                            <span className="text-neutral-200">{fmtUsd(r.currentValue)}</span>
                            <span className={`font-bold ${r.pnlUsd >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                              {r.pnlPct >= 0 ? "+" : ""}{r.pnlPct.toFixed(1)}%
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        );
      })()}

      {/* 2. OS 3 CARDS SEPARADOS POR MERCADO */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {/* CARD B3 - AÇÕES */}
        <div className="rounded-xl border border-emerald-500/25 bg-neutral-900/70 p-4 space-y-3 relative overflow-hidden group hover:border-emerald-500/40 transition">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-emerald-500 to-teal-400" />
          
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                <Landmark className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-white tracking-wide">B3 • AÇÕES</h3>
                <span className="text-[10px] text-neutral-400 font-mono block">Bolsa de Valores do Brasil</span>
              </div>
            </div>
            <span className="rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-emerald-400">
              {summary.acoes.count} {summary.acoes.count === 1 ? "ação" : "ações"}
            </span>
          </div>

          <div className="space-y-1 pt-1">
            <span className="text-[11px] uppercase tracking-wider text-neutral-400 font-mono">Patrimônio em Ações</span>
            <div className="text-2xl font-bold font-mono text-white">
              {fmtUsd(summary.acoes.currentValue)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-800/80 font-mono text-xs">
            <div>
              <span className="text-[10px] uppercase text-neutral-500 block">Total Investido</span>
              <span className="font-semibold text-neutral-300">{fmtUsd(summary.acoes.invested)}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase text-neutral-500 block">Retorno (P&L)</span>
              <span
                className={`font-bold flex items-center gap-0.5 ${
                  summary.acoes.pnlUsd >= 0 ? "text-emerald-400" : "text-red-400"
                }`}
              >
                {summary.acoes.pnlUsd >= 0 ? "+" : ""}
                {fmtUsd(summary.acoes.pnlUsd)} ({summary.acoes.pnlPct >= 0 ? "+" : ""}{summary.acoes.pnlPct.toFixed(1)}%)
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400 pt-1 border-t border-neutral-800/60">
            <span>Alocação: <strong className="text-emerald-400">{summary.acoes.sharePct.toFixed(1)}%</strong></span>
            {summary.acoes.avgDy > 0 && (
              <span className="text-neutral-300 font-semibold">DY Médio: {summary.acoes.avgDy.toFixed(1)}% a.a.</span>
            )}
          </div>
        </div>

        {/* CARD B3 - FIIS */}
        <div className="rounded-xl border border-amber-500/25 bg-neutral-900/70 p-4 space-y-3 relative overflow-hidden group hover:border-amber-500/40 transition">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-amber-500 to-yellow-400" />
          
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <Building2 className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-white tracking-wide">B3 • FIIS</h3>
                <span className="text-[10px] text-neutral-400 font-mono block">Fundos Imobiliários & Renda Passiva</span>
              </div>
            </div>
            <span className="rounded-full bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[10px] font-mono font-bold text-amber-400">
              {summary.fiis.count} {summary.fiis.count === 1 ? "fundo" : "fundos"}
            </span>
          </div>

          <div className="space-y-1 pt-1">
            <span className="text-[11px] uppercase tracking-wider text-neutral-400 font-mono">Patrimônio em FIIs</span>
            <div className="text-2xl font-bold font-mono text-white">
              {fmtUsd(summary.fiis.currentValue)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-800/80 font-mono text-xs">
            <div>
              <span className="text-[10px] uppercase text-neutral-500 block">Total Investido</span>
              <span className="font-semibold text-neutral-300">{fmtUsd(summary.fiis.invested)}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase text-neutral-500 block">Retorno (P&L)</span>
              <span
                className={`font-bold flex items-center gap-0.5 ${
                  summary.fiis.pnlUsd >= 0 ? "text-amber-400" : "text-red-400"
                }`}
              >
                {summary.fiis.pnlUsd >= 0 ? "+" : ""}
                {fmtUsd(summary.fiis.pnlUsd)} ({summary.fiis.pnlPct >= 0 ? "+" : ""}{summary.fiis.pnlPct.toFixed(1)}%)
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400 pt-1 border-t border-neutral-800/60">
            <span>Alocação: <strong className="text-amber-400">{summary.fiis.sharePct.toFixed(1)}%</strong></span>
            {summary.fiis.avgDy > 0 ? (
              <span className="text-amber-300 font-semibold">DY Isento: ~{summary.fiis.avgDy.toFixed(1)}% a.a.</span>
            ) : (
              <span className="text-neutral-500">Proventos Mensais</span>
            )}
          </div>
        </div>

        {/* CARD CRIPTO */}
        <div className="rounded-xl border border-primary/25 bg-neutral-900/70 p-4 space-y-3 relative overflow-hidden group hover:border-primary/40 transition">
          <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-primary to-cyan-400" />
          
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/15 text-primary border border-primary/30">
                <Coins className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-bold text-white tracking-wide">MERCADO CRIPTO</h3>
                <span className="text-[10px] text-neutral-400 font-mono block">Ativos Digitais & Assimetria 24/7</span>
              </div>
            </div>
            <span className="rounded-full bg-primary/15 border border-primary/30 px-2 py-0.5 text-[10px] font-mono font-bold text-primary">
              {summary.cripto.count} {summary.cripto.count === 1 ? "ativo" : "ativos"}
            </span>
          </div>

          <div className="space-y-1 pt-1">
            <span className="text-[11px] uppercase tracking-wider text-neutral-400 font-mono">Patrimônio Cripto</span>
            <div className="text-2xl font-bold font-mono text-white">
              {fmtUsd(summary.cripto.currentValue)}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-800/80 font-mono text-xs">
            <div>
              <span className="text-[10px] uppercase text-neutral-500 block">Total Investido</span>
              <span className="font-semibold text-neutral-300">{fmtUsd(summary.cripto.invested)}</span>
            </div>
            <div>
              <span className="text-[10px] uppercase text-neutral-500 block">Retorno (P&L)</span>
              <span
                className={`font-bold flex items-center gap-0.5 ${
                  summary.cripto.pnlUsd >= 0 ? "text-emerald-400" : "text-red-400"
                }`}
              >
                {summary.cripto.pnlUsd >= 0 ? "+" : ""}
                {fmtUsd(summary.cripto.pnlUsd)} ({summary.cripto.pnlPct >= 0 ? "+" : ""}{summary.cripto.pnlPct.toFixed(1)}%)
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono text-neutral-400 pt-1 border-t border-neutral-800/60">
            <span>Alocação: <strong className="text-primary">{summary.cripto.sharePct.toFixed(1)}%</strong></span>
            <span className="text-neutral-400">Liquidez Global</span>
          </div>
        </div>
      </div>

      {/* 3. FILTROS RÁPIDOS DA TABELA DE ATIVOS */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-neutral-400" />
          <span className="text-xs font-mono uppercase text-neutral-400 font-semibold">Filtrar Ativos:</span>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              onClick={() => setCategoryFilter("ALL")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition font-mono ${
                categoryFilter === "ALL"
                  ? "bg-white text-black shadow-sm"
                  : "bg-neutral-800 text-neutral-400 hover:text-white hover:bg-neutral-700"
              }`}
            >
              Todos ({summary.rows.length})
            </button>
            <button
              onClick={() => setCategoryFilter("ACAO")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition font-mono flex items-center gap-1.5 ${
                categoryFilter === "ACAO"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "bg-neutral-800 text-neutral-400 hover:text-emerald-300 hover:bg-neutral-700"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Ações B3 ({summary.acoes.count})
            </button>
            <button
              onClick={() => setCategoryFilter("FII")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition font-mono flex items-center gap-1.5 ${
                categoryFilter === "FII"
                  ? "bg-amber-600 text-white shadow-sm"
                  : "bg-neutral-800 text-neutral-400 hover:text-amber-300 hover:bg-neutral-700"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              FIIs B3 ({summary.fiis.count})
            </button>
            <button
              onClick={() => setCategoryFilter("CRIPTO")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition font-mono flex items-center gap-1.5 ${
                categoryFilter === "CRIPTO"
                  ? "bg-primary text-white shadow-sm"
                  : "bg-neutral-800 text-neutral-400 hover:text-primary hover:bg-neutral-700"
              }`}
            >
              <span className="h-2 w-2 rounded-full bg-primary" />
              Cripto ({summary.cripto.count})
            </button>
          </div>
        </div>

        <div className="text-xs text-neutral-500 font-mono">
          Exibindo {displayedRows.length} de {summary.rows.length} posições
        </div>
      </div>

      {/* Tabela dos Ativos em Carteira com o Termômetro */}
      <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-neutral-300">
            <thead className="border-b border-neutral-800 bg-neutral-950/50 text-xs uppercase font-mono text-neutral-400">
              <tr>
                <th className="px-4 py-3">Ativo / Mercado</th>
                <th className="px-4 py-3">Qtd / Preço Pago</th>
                <th className="px-4 py-3">Preço Atual</th>
                <th className="px-4 py-3">Posição Atual</th>
                <th className="px-4 py-3">Retorno (P&L)</th>
                <th className="px-4 py-3">🌡️ Termômetro Estratégico</th>
                <th className="px-4 py-3 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-800">
              {summary.rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-16 text-center text-neutral-400">
                    <div className="max-w-md mx-auto space-y-3">
                      <Wallet className="mx-auto h-12 w-12 text-neutral-600" />
                      <p className="text-base font-bold text-white">Sua carteira está vazia no momento.</p>
                      <p className="text-xs text-neutral-400 leading-relaxed">
                        Escolha por onde deseja começar para registrar suas compras do Nubank ou de Cripto:
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-3 pt-3">
                        <Link
                          to="/b3"
                          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2.5 text-xs font-semibold text-white transition shadow-sm"
                        >
                          <Landmark className="h-4 w-4" />
                          Mercado B3 & Dividendos
                        </Link>
                        <Link
                          to="/ativos"
                          className="inline-flex items-center gap-2 rounded-xl bg-primary hover:bg-primary/90 px-4 py-2.5 text-xs font-semibold text-white transition shadow-sm"
                        >
                          <Radar className="h-4 w-4" />
                          Radar & Recomendações Cripto
                        </Link>
                      </div>
                    </div>
                  </td>
                </tr>
              ) : displayedRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-12 text-center text-neutral-400">
                    <div className="max-w-xs mx-auto space-y-2">
                      <Filter className="mx-auto h-8 w-8 text-neutral-600" />
                      <p className="text-sm font-semibold text-white">Nenhum ativo nesta categoria</p>
                      <p className="text-xs text-neutral-500">
                        Você ainda não possui ativos registrados sob este filtro.
                      </p>
                      <button
                        onClick={() => setCategoryFilter("ALL")}
                        className="mt-2 text-xs text-emerald-400 hover:underline font-mono"
                      >
                        Ver todas as posições ({summary.rows.length})
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                displayedRows.map((row) => (
                  <tr key={row.id} className="hover:bg-neutral-800/40 transition">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-semibold text-white">
                        <span>{row.name}</span>
                        {/* Link externo inteligente: Status Invest para B3, CoinGecko para Cripto */}
                        {row.isB3 ? (
                          <a
                            href={`https://statusinvest.com.br/${row.marketCategory === "FII" ? "fundos-imobiliarios" : "acoes"}/${row.symbol.toLowerCase()}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-neutral-500 hover:text-emerald-400 transition"
                            title="Ver cotação e RI oficial no Status Invest"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <a
                            href={getCoinGeckoUrl(null, row.name, row.symbol)}
                            target="_blank"
                            rel="noreferrer"
                            className="text-neutral-500 hover:text-emerald-400 transition"
                            title="Ver cotação oficial no CoinGecko"
                          >
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 mt-0.5">
                        <span className="text-xs text-neutral-400 font-mono font-bold">{row.symbol}</span>
                        {row.marketCategory === "FII" ? (
                          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold text-amber-400 border border-amber-500/30">
                            FII B3
                          </span>
                        ) : row.marketCategory === "ACAO" ? (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-400 border border-emerald-500/30">
                            AÇÃO B3
                          </span>
                        ) : (
                          <span className="rounded bg-primary/15 px-1.5 py-0.5 text-[9px] font-bold text-primary border border-primary/20">
                            CRIPTO
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3 font-mono text-xs">
                      <div className="text-white font-semibold">{row.amount} {row.symbol}</div>
                      <div className="text-neutral-400">Pago: {fmtUsd(row.invested / (row.amount || 1))}</div>
                    </td>

                    <td className="px-4 py-3 font-mono text-xs">
                      <div className="flex items-center gap-1.5">
                        <span className="text-white font-bold">{fmtUsd(row.currentPrice)}</span>
                        {row.isFallbackPrice && (
                          <span className="rounded bg-amber-500/20 border border-amber-500/40 text-amber-300 px-1 py-0.2 text-[9px] font-bold">
                            OFFLINE / ESTIMADO
                          </span>
                        )}
                      </div>
                      {row.isB3 && row.b3Asset && (
                        <div className="text-[11px] text-emerald-400 font-medium">
                          DY {row.b3Asset.dividend_yield.toFixed(1)}%
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3 font-mono text-xs">
                      <div className="text-white font-bold">{fmtUsd(row.currentValue)}</div>
                      <div className="text-[11px] text-neutral-400">Custo: {fmtUsd(row.invested)}</div>
                    </td>

                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">
                      <div className={`font-bold ${row.pnlUsd >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                        {fmtUsd(row.pnlUsd)}
                      </div>
                      <div className={`text-[11px] font-semibold ${row.pnlPct >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                        {row.pnlPct >= 0 ? "+" : ""}{row.pnlPct.toFixed(2)}%
                      </div>
                    </td>

                    {/* Coluna do Termômetro */}
                    <td className="px-4 py-3 max-w-xs">
                      <div className="space-y-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-black uppercase tracking-wider border ${row.thermometer.badgeClass}`}
                        >
                          <Flame className="h-3 w-3 shrink-0" />
                          {row.thermometer.action}
                        </span>
                        <p className="text-[11px] text-neutral-400 leading-snug">
                          {row.thermometer.tip}
                        </p>
                      </div>
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <button
                        onClick={() => startEdit(row, row._idx)}
                        className="rounded p-1.5 text-neutral-400 hover:bg-neutral-800 hover:text-emerald-400 transition mr-1"
                        title="Editar compra"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => removePosition(row.id)}
                        className="rounded p-1.5 text-neutral-500 hover:bg-neutral-800 hover:text-red-400 transition"
                        title="Remover da carteira"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Edição de Compra — Completo */}
      {editingPosition && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-xl border border-neutral-800 bg-neutral-900 p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Pencil className="h-4 w-4 text-emerald-400" />
                  Editar Compra: {editingPosition.name} ({editingPosition.symbol})
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Altere quantidade, preço, data e mercado de registro.
                </p>
              </div>
              <button
                onClick={() => setEditingPosition(null)}
                className="text-neutral-400 hover:text-white p-1"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={saveEdit} className="space-y-4 pt-1">

              {/* ── MERCADO DO ATIVO ── */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-2">
                  📊 Mercado / Tipo de Ativo
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setEditMarketCategory("ACAO");
                      setEditCurrency("BRL");
                    }}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-bold transition ${
                      editMarketCategory === "ACAO"
                        ? "bg-emerald-600/30 border-emerald-500 text-emerald-300"
                        : "bg-neutral-800 border-neutral-700 text-neutral-400 hover:border-neutral-500"
                    }`}
                  >
                    <Landmark className="h-4 w-4" />
                    <span>Ação B3</span>
                    <span className="text-[9px] font-normal opacity-70">Nubank / XP / Rico</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditMarketCategory("FII");
                      setEditCurrency("BRL");
                    }}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-bold transition ${
                      editMarketCategory === "FII"
                        ? "bg-amber-600/30 border-amber-500 text-amber-300"
                        : "bg-neutral-800 border-neutral-700 text-neutral-400 hover:border-neutral-500"
                    }`}
                  >
                    <Building2 className="h-4 w-4" />
                    <span>FII B3</span>
                    <span className="text-[9px] font-normal opacity-70">Fundo Imobiliário</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setEditMarketCategory("CRIPTO");
                      setEditCurrency("USD");
                    }}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-3 text-xs font-bold transition ${
                      editMarketCategory === "CRIPTO"
                        ? "bg-primary/30 border-primary text-primary"
                        : "bg-neutral-800 border-neutral-700 text-neutral-400 hover:border-neutral-500"
                    }`}
                  >
                    <Coins className="h-4 w-4" />
                    <span>Cripto</span>
                    <span className="text-[9px] font-normal opacity-70">Bitcoin / Altcoins</span>
                  </button>
                </div>

                {/* Badge de confirmação do mercado selecionado */}
                <div className={`mt-2 rounded-lg px-3 py-2 text-xs font-mono border ${
                  editMarketCategory === "ACAO"
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300"
                    : editMarketCategory === "FII"
                    ? "bg-amber-500/10 border-amber-500/30 text-amber-300"
                    : "bg-primary/10 border-primary/30 text-primary"
                }`}>
                  {editMarketCategory === "ACAO" && "✅ Classificado como Ação da Bolsa B3 (cotação em R$)"}
                  {editMarketCategory === "FII" && "✅ Classificado como Fundo Imobiliário B3 (renda passiva em R$)"}
                  {editMarketCategory === "CRIPTO" && "✅ Classificado como Criptoativo (cotação global em USD)"}
                </div>
              </div>

              {/* ── QUANTIDADE ── */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Quantidade ({editingPosition.symbol})
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                  placeholder={editMarketCategory !== "CRIPTO" ? "Ex: 100" : "Ex: 0.00345"}
                />
              </div>

              {/* ── PREÇO UNITÁRIO + MOEDA ── */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-neutral-300">
                    Preço Unitário Pago ({editCurrency === "BRL" ? "Real R$" : "Dólar $"})
                  </label>

                  {/* Seletor de moeda */}
                  <div className="flex items-center rounded-lg border border-neutral-700 bg-neutral-800 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => handleToggleEditCurrency("BRL")}
                      className={editCurrency === "BRL"
                        ? "rounded px-2.5 py-1 font-bold transition bg-emerald-600 text-white"
                        : "rounded px-2.5 py-1 font-semibold transition text-neutral-400 hover:text-white"}
                    >
                      R$ Real
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleEditCurrency("USD")}
                      className={editCurrency === "USD"
                        ? "rounded px-2.5 py-1 font-bold transition bg-primary text-white"
                        : "rounded px-2.5 py-1 font-semibold transition text-neutral-400 hover:text-white"}
                    >
                      $ Dólar
                    </button>
                  </div>
                </div>

                <input
                  type="number"
                  step="any"
                  required
                  value={editBuyPrice}
                  onChange={(e) => setEditBuyPrice(e.target.value)}
                  className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                  placeholder={editCurrency === "BRL" ? "Ex: 22.80" : "Ex: 95000.00"}
                />
              </div>

              {/* ── DATA DA COMPRA ── */}
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  📅 Data da Compra
                </label>
                <input
                  type="date"
                  value={editBoughtAt}
                  onChange={(e) => setEditBoughtAt(e.target.value)}
                  className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                />
              </div>

              {/* ── TOTAL DESEMBOLSADO ── */}
              {editAmount && editBuyPrice && (
                <div className="flex items-center justify-between text-xs rounded-lg bg-neutral-800/80 px-3 py-2.5 text-neutral-300 border border-neutral-700/60 font-mono">
                  <span>💰 Total desembolsado:</span>
                  <strong className="text-emerald-400 font-bold">
                    {editCurrency === "BRL" ? "R$ " : "$ "}
                    {(parseFloat(editAmount || "0") * parseFloat(editBuyPrice || "0")).toLocaleString("pt-BR", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: editCurrency === "USD" ? 6 : 2,
                    })}
                  </strong>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-neutral-800">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setEditingPosition(null)}
                  className="text-xs border-neutral-700 text-neutral-300 hover:bg-neutral-800"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs"
                >
                  Salvar Alterações
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
