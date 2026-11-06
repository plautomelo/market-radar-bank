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
} from "lucide-react";
import { fmtUsd, fmtPct, useUserCurrency, USD_TO_BRL_RATE, getUsdToBrlRate } from "@/lib/data";
import { calculateAssetScore } from "@/lib/scoring";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/relatorios")({
  component: CarteiraTermometroPage,
});

export interface PortfolioPosition {
  id: string;
  assetId: string;
  symbol: string;
  name: string;
  amount: number;       // Quantidade de moedas
  buyPriceUsd: number;  // Preço pago por moeda
  boughtAt: string;     // Data da compra
}

const STORAGE_KEY = "crypto_radar_portfolio_v1";

export function getStoredPortfolio(): PortfolioPosition[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: any, idx: number) => ({
      id: item.id || `pos_${idx}_${Date.now()}`,
      assetId: item.assetId || "",
      symbol: item.symbol || "",
      name: item.name || "",
      amount: Number(item.amount) || 0,
      buyPriceUsd: Number(item.buyPriceUsd) || 0,
      boughtAt: item.boughtAt ? String(item.boughtAt).slice(0, 10) : new Date().toISOString().slice(0, 10),
    }));
  } catch {
    return [];
  }
}

export function saveStoredPortfolio(items: PortfolioPosition[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

function CarteiraTermometroPage() {
  const [positions, setPositions] = useState<PortfolioPosition[]>([]);

  useEffect(() => {
    setPositions(getStoredPortfolio());
  }, []);

  // Busca cotações atuais de mercado no Supabase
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

  const removePosition = (id: string) => {
    const next = positions.filter((p) => p.id !== id);
    setPositions(next);
    saveStoredPortfolio(next);
  };

  const userCur = useUserCurrency();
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
    const price = Number(pos.buyPriceUsd) || 0;
    const rate = getUsdToBrlRate();
    setEditCurrency(userCur);
    if (userCur === "BRL") {
      setEditBuyPrice(price > 0 ? (price * rate).toFixed(2) : "");
    } else {
      setEditBuyPrice(price > 0 ? String(price) : "");
    }
    const cleanDate = pos.boughtAt ? String(pos.boughtAt).slice(0, 10) : new Date().toISOString().slice(0, 10);
    setEditBoughtAt(cleanDate);
  };

  const handleToggleEditCurrency = (newC: "BRL" | "USD") => {
    if (newC === editCurrency) return;
    const p = parseFloat(editBuyPrice);
    const rate = getUsdToBrlRate();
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

    const rate = getUsdToBrlRate();
    const finalPriceUsd = editCurrency === "BRL" ? priceNum / rate : priceNum;

    const next = positions.map((p, idx) => {
      const isTarget = (editingPosition?.id && p.id === editingPosition.id) || (editingIndex !== null && idx === editingIndex);
      if (isTarget) {
        return {
          ...p,
          amount: amountNum,
          buyPriceUsd: finalPriceUsd,
          boughtAt: editBoughtAt || p.boughtAt || new Date().toISOString().slice(0, 10),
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

  // Cálculos consolidados da carteira
  const summary = useMemo(() => {
    let totalInvested = 0;
    let totalCurrentValue = 0;

    const rows = positions.map((p, pIdx) => {
      const m = latestMarket.get(p.assetId);
      const currentPrice = m ? Number(m.price_usd || 0) : p.buyPriceUsd;
      const invested = p.amount * p.buyPriceUsd;
      const currentValue = p.amount * currentPrice;
      const pnlUsd = currentValue - invested;
      const pnlPct = invested > 0 ? (pnlUsd / invested) * 100 : 0;

      totalInvested += invested;
      totalCurrentValue += currentValue;

      // Cálculo do Score Institucional do ativo
      const score = calculateAssetScore({
        name: p.name,
        symbol: p.symbol,
        marketCapUsd: m ? Number(m.market_cap) : null,
        volume24hUsd: m ? Number(m.volume_24h) : null,
      });

      // LÓGICA DO TERMÔMETRO ESTRATÉGICO
      let thermometer: {
        signal: string;
        action: string;
        badgeClass: string;
        tip: string;
      };

      if (score.totalScore >= 78) {
        // Ativo com fundamentos excelentes (ex: BTC, ETH, SOL)
        if (pnlPct <= -10) {
          thermometer = {
            signal: "OPORTUNIDADE DE OURO",
            action: "🟢 ACUMULAR MAIS (DCA)",
            badgeClass: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
            tip: "O ativo está sangrando no mercado, mas seus fundamentos são nota máxima. Excelente momento para abaixar seu preço médio!",
          };
        } else if (pnlPct >= 50) {
          thermometer = {
            signal: "LUCRO FORTE",
            action: "🟡 MANTER / PARCIAL",
            badgeClass: "bg-blue-500/20 text-blue-300 border-blue-500/30",
            tip: "Posição com forte valorização. Considere realizar uma fatia de lucro e deixar o restante render.",
          };
        } else {
          thermometer = {
            signal: "FUNDAMENTO SÓLIDO",
            action: "🟢 MANTER & ACUMULAR",
            badgeClass: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
            tip: "Ativo excelente e no radar de acumulação permanente.",
          };
        }
      } else if (score.totalScore >= 50) {
        // Ativo neutro
        thermometer = {
          signal: "NEUTRO / LATERAL",
          action: "🟡 OBSERVAR",
          badgeClass: "bg-amber-500/20 text-amber-300 border-amber-500/30",
          tip: "Fundamentos estáveis sem grande catalisador. Evite novos aportes relevantes no momento.",
        };
      } else {
        // Ativo com nota baixa / risco
        thermometer = {
          signal: "ALERTA DE RUÍNA",
          action: "🔴 VENDA / STOP LOSS",
          badgeClass: "bg-red-500/20 text-red-300 border-red-500/30",
          tip: "Atenção: Os fundamentos desta moeda são frágeis. Avalie sair da posição antes de perdas maiores.",
        };
      }

      return {
        ...p,
        _idx: pIdx,
        currentPrice,
        invested,
        currentValue,
        pnlUsd,
        pnlPct,
        score,
        thermometer,
      };
    });

    const totalPnlUsd = totalCurrentValue - totalInvested;
    const totalPnlPct = totalInvested > 0 ? (totalPnlUsd / totalInvested) * 100 : 0;

    return { rows, totalInvested, totalCurrentValue, totalPnlUsd, totalPnlPct };
  }, [positions, latestMarket]);

  return (
    <div className="space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Wallet className="h-6 w-6 text-emerald-400" />
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Minha Carteira & Termômetro Estratégico
            </h1>
          </div>
          <p className="text-sm text-neutral-400 mt-1">
            Rastreamento de rentabilidade real com recomendações táticas calculadas pelo algoritmo.
          </p>
        </div>

        <Link
          to="/laboratorio"
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-semibold text-white transition"
        >
          <PlusCircle className="h-4 w-4" />
          Registrar Compra no Laboratório
        </Link>
      </header>

      {/* Cards de Métricas do Portfólio */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <span className="text-xs text-neutral-400 uppercase tracking-wider">Valor Investido Total</span>
          <div className="mt-2 text-2xl font-bold text-white">
            {fmtUsd(summary.totalInvested)}
          </div>
          <p className="text-xs text-neutral-500 mt-1">{positions.length} ativo(s) na carteira</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <span className="text-xs text-neutral-400 uppercase tracking-wider">Patrimônio Atual</span>
          <div className="mt-2 text-2xl font-bold text-white">
            {fmtUsd(summary.totalCurrentValue)}
          </div>
          <p className="text-xs text-neutral-500 mt-1">Preços atualizados em tempo real</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <span className="text-xs text-neutral-400 uppercase tracking-wider">Resultado (P&L em USD)</span>
          <div
            className={`mt-2 text-2xl font-bold flex items-center gap-1 ${
              summary.totalPnlUsd >= 0 ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {summary.totalPnlUsd >= 0 ? <ArrowUpRight className="h-5 w-5" /> : <ArrowDownRight className="h-5 w-5" />}
            {fmtUsd(summary.totalPnlUsd)}
          </div>
          <p className="text-xs text-neutral-500 mt-1">Lucro / Prejuízo líquido</p>
        </div>

        <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
          <span className="text-xs text-neutral-400 uppercase tracking-wider">Rentabilidade Percentual</span>
          <div
            className={`mt-2 text-2xl font-bold ${
              summary.totalPnlPct >= 0 ? "text-emerald-400" : "text-red-400"
            }`}
          >
            {summary.totalPnlPct >= 0 ? "+" : ""}{summary.totalPnlPct.toFixed(2)}%
          </div>
          <p className="text-xs text-neutral-500 mt-1">Retorno sobre o capital</p>
        </div>
      </div>

      {/* Tabela dos Ativos em Carteira com o Termômetro */}
      <div className="overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/60">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-neutral-300">
            <thead className="border-b border-neutral-800 bg-neutral-950/50 text-xs uppercase text-neutral-400">
              <tr>
                <th className="px-4 py-3">Ativo</th>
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
                  <td colSpan={7} className="px-4 py-12 text-center text-neutral-500">
                    Sua carteira está vazia no momento.<br />
                    Vá no menu <Link to="/laboratorio" className="text-emerald-400 underline font-semibold">Laboratório</Link>, clique em qualquer moeda e registre sua primeira compra!
                  </td>
                </tr>
              ) : (
                summary.rows.map((row) => (
                  <tr key={row.id} className="hover:bg-neutral-800/40 transition">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-semibold text-white">
                        <span>{row.name}</span>
                        <a
                          href={`https://www.coingecko.com/en/search?q=${encodeURIComponent(row.symbol)}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-neutral-500 hover:text-emerald-400 transition"
                          title="Ver cotação oficial no CoinGecko"
                        >
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <div className="text-xs text-neutral-400 font-mono">{row.symbol}</div>
                    </td>

                    <td className="px-4 py-3 font-mono text-xs">
                      <div className="text-white">{row.amount} {row.symbol}</div>
                      <div className="text-neutral-400">Pago: {fmtUsd(row.buyPriceUsd)}</div>
                    </td>

                    <td className="px-4 py-3 font-mono text-xs">
                      <div className="text-white font-semibold">{fmtUsd(row.currentPrice)}</div>
                      <div className="text-[11px] text-neutral-400">Score: {row.score.totalScore}/100</div>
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
                  Quantidade de Moedas ({editingPosition.symbol})
                </label>
                <input
                  type="number"
                  step="any"
                  required
                  value={editAmount}
                  onChange={(e) => setEditAmount(e.target.value)}
                  className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                  placeholder="Ex: 0.25"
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
                  placeholder={editCurrency === "BRL" ? "Ex: 540000.00" : "Ex: 95000.00"}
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

              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1">
                  Data da Compra
                </label>
                <input
                  type="date"
                  value={editBoughtAt}
                  onChange={(e) => setEditBoughtAt(e.target.value)}
                  className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-800">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingPosition(null)}
                  className="border-neutral-700 hover:bg-neutral-800 text-neutral-300 text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  onClick={() => saveEdit()}
                  className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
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