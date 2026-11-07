import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useEffect, useMemo } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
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
  type PortfolioPosition,
} from "@/lib/data";
import { calculateAssetScore } from "@/lib/scoring";
import { getB3Assets, B3Stock } from "@/lib/b3";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/relatorios")({
  component: CarteiraTermometroPage,
});

export { getStoredPortfolio, saveStoredPortfolio, type PortfolioPosition };

function CarteiraTermometroPage() {
  const [positions, setPositions] = useState<PortfolioPosition[]>([]);
  const userCur = useUserCurrency();
  const rate = getUsdToBrlRate();

  useEffect(() => {
    syncPortfolioWithCloud().then((items) => setPositions(items));
  }, []);

  // Busca cotações atuais de mercado de Cripto no Supabase
  const { data: latestMarket = new Map<string, any>() } = useQuery({
    queryKey: ["portfolio_market_feed"],
    queryFn: async () => {
      const { data } = await supabase
        .from("market_observations")
        .select("asset_id, price_usd, market_cap, volume_24h, price_change_24h, observed_at")
        .order("observed_at", { ascending: false });

      const map = new Map<string, any>();
      (data || []).forEach((obs) => {
        if (!map.has(obs.asset_id)) map.set(obs.asset_id, obs);
      });
      return map;
    },
    refetchInterval: 30000,
  });

  // Mapeamento dos ativos da B3 para cotações e métricas atualizadas
  const b3AssetsMap = useMemo(() => {
    const map = new Map<string, B3Stock>();
    try {
      getB3Assets().forEach((a) => {
        map.set(a.ticker.toUpperCase(), a);
      });
    } catch {}
    return map;
  }, []);

  const removePosition = (id: string) => {
    const next = positions.filter((p) => p.id !== id);
    setPositions(next);
    saveStoredPortfolio(next);
  };

  // Estado e métodos para Edição da Compra com suporte a Real R$ e Dólar $
  const [editingPosition, setEditingPosition] = useState<PortfolioPosition | null>(null);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editCurrency, setEditCurrency] = useState<"BRL" | "USD">("USD");
  const [editAmount, setEditAmount] = useState<string>("");
  const [editBuyPrice, setEditBuyPrice] = useState<string>("");
  const [editBoughtAt, setEditBoughtAt] = useState<string>("");

  const startEdit = (pos: PortfolioPosition, idx?: number) => {
    setEditingPosition(pos);
    setEditingIndex(typeof idx === "number" ? idx : null);
    setEditAmount(pos.amount ? String(pos.amount) : "");

    // Normalização segura do preço pago
    let price = Number(pos.buyPriceUsd) || 0;
    const isB3 = pos.id?.startsWith("b3_") || pos.buyCurrency === "BRL";
    if (isB3 && price > 5 && pos.buyCurrency === "BRL") {
      // Já salvo em BRL
      price = price / rate;
    }

    setEditCurrency(userCur);
    if (userCur === "BRL") {
      setEditBuyPrice(price > 0 ? (price * rate).toFixed(2) : "");
    } else {
      setEditBuyPrice(price > 0 ? String(price) : "");
    }
    const cleanDate = pos.boughtAt || pos.date ? String(pos.boughtAt || pos.date).slice(0, 10) : new Date().toISOString().slice(0, 10);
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

    const finalPriceUsd = editCurrency === "BRL" ? priceNum / rate : priceNum;

    const next = positions.map((p, idx) => {
      const isTarget = (editingPosition?.id && p.id === editingPosition.id) || (editingIndex !== null && idx === editingIndex);
      if (isTarget) {
        return {
          ...p,
          amount: amountNum,
          buyPriceUsd: finalPriceUsd,
          buyCurrency: editCurrency,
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

  // Cálculos consolidados da carteira (Multi-Mercado: B3 + Cripto)
  const summary = useMemo(() => {
    let totalInvested = 0;
    let totalCurrentValue = 0;

    const rows = positions.map((p, pIdx) => {
      const symUpper = p.symbol ? p.symbol.toUpperCase() : "";
      const b3Asset = b3AssetsMap.get(symUpper) || b3AssetsMap.get(p.assetId?.toUpperCase());
      const isB3 = !!b3Asset || p.id?.startsWith("b3_") || p.buyCurrency === "BRL";

      // Normalização do preço de compra:
      // Se for ativo B3 e buyPriceUsd foi salvo sem dividir pelo rate (ex: 22.80 em vez de 22.80 / 5.50), normalizamos para USD base
      let normalizedBuyPriceUsd = p.buyPriceUsd;
      if (isB3 && p.buyCurrency === "BRL" && p.buyPriceUsd > 10 && !p.id?.includes("_usd_")) {
        // Detecta se foi salvo em BRL cru
        normalizedBuyPriceUsd = p.buyPriceUsd / rate;
      }

      // Preço atual de mercado
      let currentPriceUsd = normalizedBuyPriceUsd;
      if (isB3) {
        if (b3Asset && b3Asset.current_price > 0) {
          currentPriceUsd = b3Asset.current_price / rate;
        }
      } else {
        const m = latestMarket.get(p.assetId);
        if (m && m.price_usd) {
          currentPriceUsd = Number(m.price_usd);
        }
      }

      const invested = p.amount * normalizedBuyPriceUsd;
      const currentValue = p.amount * currentPriceUsd;
      const pnlUsd = currentValue - invested;
      const pnlPct = invested > 0 ? (pnlUsd / invested) * 100 : 0;

      totalInvested += invested;
      totalCurrentValue += currentValue;

      // TERMÔMETRO ESTRATÉGICO
      let thermometer: {
        signal: string;
        action: string;
        badgeClass: string;
        tip: string;
      };

      if (isB3 && b3Asset) {
        // Lógica do Termômetro para Ações da B3
        if (b3Asset.signal === "FORTE COMPRA") {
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
          } else if (pnlPct >= 50) {
            thermometer = {
              signal: "LUCRO FORTE",
              action: "🟡 REALIZAR PARCIAL",
              badgeClass: "bg-blue-500/20 text-blue-300 border-blue-500/30",
              tip: "Forte valorização acumulada. Considere realizar uma fatia de lucro.",
            };
          } else {
            thermometer = {
              signal: "FUNDAMENTO SÓLIDO",
              action: "🟢 MANTER & ACUMULAR",
              badgeClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
              tip: "Ativo consagrado e no radar de acumulação permanente.",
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

    return { rows, totalInvested, totalCurrentValue, totalPnlUsd, totalPnlPct };
  }, [positions, latestMarket, b3AssetsMap, rate]);

  function bazinUpsideText(asset: B3Stock): string {
    return asset.graham_price > 0 ? asset.graham_price.toFixed(2) : asset.current_price.toFixed(2);
  }

  return (
    <div className="space-y-6">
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
        </div>
      </header>

      {/* Cards de Métricas do Portfólio */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <span className="text-xs text-neutral-400 uppercase tracking-wider font-mono">Valor Investido Total</span>
          <div className="mt-2 text-2xl font-bold text-white font-mono">
            {fmtUsd(summary.totalInvested)}
          </div>
          <p className="text-xs text-neutral-500 mt-1">{positions.length} posição(ões) registrada(s)</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <span className="text-xs text-neutral-400 uppercase tracking-wider font-mono">Patrimônio Atual</span>
          <div className="mt-2 text-2xl font-bold text-white font-mono">
            {fmtUsd(summary.totalCurrentValue)}
          </div>
          <p className="text-xs text-neutral-500 mt-1">Cotações da B3 e Cripto ao vivo</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <span className="text-xs text-neutral-400 uppercase tracking-wider font-mono">Resultado (P&L Líquido)</span>
          <div
            className={`mt-2 text-2xl font-bold font-mono flex items-center gap-1 ${
              summary.totalPnlUsd >= 0 ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {summary.totalPnlUsd >= 0 ? <ArrowUpRight className="h-5 w-5" /> : <ArrowDownRight className="h-5 w-5" />}
            {fmtUsd(summary.totalPnlUsd)}
          </div>
          <p className="text-xs text-neutral-500 mt-1">Lucro / Prejuízo da carteira</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <span className="text-xs text-neutral-400 uppercase tracking-wider font-mono">Rentabilidade Percentual</span>
          <div
            className={`mt-2 text-2xl font-bold font-mono ${
              summary.totalPnlPct >= 0 ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {summary.totalPnlPct >= 0 ? "+" : ""}{summary.totalPnlPct.toFixed(2)}%
          </div>
          <p className="text-xs text-neutral-500 mt-1">Retorno sobre o capital investido</p>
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
              ) : (
                summary.rows.map((row) => (
                  <tr key={row.id} className="hover:bg-neutral-800/40 transition">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-semibold text-white">
                        <span>{row.name}</span>
                        {/* Link externo inteligente: Status Invest para B3, CoinGecko para Cripto */}
                        {row.isB3 ? (
                          <a
                            href={`https://statusinvest.com.br/${row.b3Asset?.category === "FII" ? "fundos-imobiliarios" : "acoes"}/${row.symbol.toLowerCase()}`}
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
                        {row.isB3 ? (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.2 text-[9px] font-bold text-emerald-400 border border-emerald-500/20">
                            B3
                          </span>
                        ) : (
                          <span className="rounded bg-primary/15 px-1.5 py-0.2 text-[9px] font-bold text-primary border border-primary/20">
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
                      <div className="text-white font-bold">{fmtUsd(row.currentPrice)}</div>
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

      {/* Modal de Edição de Compra */}
      {editingPosition && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-xl border border-neutral-800 bg-neutral-900 p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
              <div>
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <Pencil className="h-4 w-4 text-emerald-400" />
                  Editar Compra: {editingPosition.name} ({editingPosition.symbol})
                </h3>
                <p className="text-xs text-neutral-400 mt-0.5">
                  Altere a quantidade, o preço pago ou a data da compra.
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
                  placeholder="Ex: 100"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-neutral-300">
                    Preço Unitário Pago ({editCurrency === "BRL" ? "Real R$" : "Dólar $"})
                  </label>
                  
                  {/* Seletor Real R$ vs Dólar $ na Edição */}
                  <div className="flex items-center rounded-lg border border-neutral-700 bg-neutral-800 p-0.5 text-[10px]">
                    <button
                      type="button"
                      onClick={() => handleToggleEditCurrency("BRL")}
                      className={editCurrency === "BRL" ? "rounded px-2 py-0.5 font-semibold transition bg-emerald-600 text-white" : "rounded px-2 py-0.5 font-semibold transition text-neutral-400 hover:text-white"}
                    >
                      Real R$
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleEditCurrency("USD")}
                      className={editCurrency === "USD" ? "rounded px-2 py-0.5 font-semibold transition bg-primary text-white" : "rounded px-2 py-0.5 font-semibold transition text-neutral-400 hover:text-white"}
                    >
                      Dólar $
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

              {editAmount && editBuyPrice && (
                <div className="flex items-center justify-between text-xs rounded-lg bg-neutral-800/80 px-3 py-2 text-neutral-300 border border-neutral-700/60 font-mono">
                  <span>Total desembolsado:</span>
                  <strong className="text-emerald-400 font-bold">
                    {editCurrency === "BRL" ? "R$ " : "$ "}
                    {(parseFloat(editAmount || "0") * parseFloat(editBuyPrice || "0")).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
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
