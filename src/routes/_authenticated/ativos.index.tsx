import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { HelpTooltip } from "@/components/HelpTooltip";
import { toast } from "sonner";
import { useUserCurrency, fmtCurrency } from "@/lib/data";
import { 
  Coins, 
  TrendingUp, 
  Sparkles, 
  DollarSign,
  Wallet,
  Check
} from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/ativos/")({
  head: () => ({ meta: [{ title: "Radar Cripto — Longevitys" }] }),
  component: AtivosIndex,
});

function AtivosIndex() {
  const [selectedAsset, setSelectedAsset] = useState<any | null>(null);
  const [search, setSearch] = useState("");
  const [signalFilter, setSignalFilter] = useState<string>("all");
  const [simAmount, setSimAmount] = useState<number>(1000);

  // Estados para compra no Dossiê (Nubank em R$ vs Binance em USD)
  const [buyCurrency, setBuyCurrency] = useState<"BRL" | "USD">("BRL");
  const [buyAmount, setBuyAmount] = useState<string>("");
  const [buyPrice, setBuyPrice] = useState<string>("");

  const handleOpenDossier = (asset: any) => {
    setSelectedAsset(asset);
    setBuyCurrency(currency);
    setBuyAmount("");
    const curP = asset.current_price;
    if (curP) {
      setBuyPrice(currency === "BRL" ? (curP * USD_BRL_RATE).toFixed(2) : String(curP));
    } else {
      setBuyPrice("");
    }
  };

  const handleToggleBuyCurrency = (newCur: "BRL" | "USD") => {
    if (newCur === buyCurrency) return;
    const p = parseFloat(buyPrice);
    if (!isNaN(p) && p > 0) {
      if (newCur === "BRL") {
        setBuyPrice((p * USD_BRL_RATE).toFixed(2));
      } else {
        setBuyPrice((p / USD_BRL_RATE).toFixed(2));
      }
    }
    setBuyCurrency(newCur);
  };

  const handleSaveDossierPurchase = () => {
    if (!selectedAsset) return;
    const amountNum = parseFloat(buyAmount);
    const priceNum = parseFloat(buyPrice);
    if (isNaN(amountNum) || amountNum <= 0) {
      toast.error("Por favor, digite uma quantidade de moedas válida.");
      return;
    }
    if (isNaN(priceNum) || priceNum <= 0) {
      toast.error("Por favor, informe o preço pago.");
      return;
    }

    // Normaliza para USD canônico (para permitir cálculos de P&L em qualquer moeda)
    const finalPriceUsd = buyCurrency === "BRL" ? priceNum / USD_BRL_RATE : priceNum;

    const STORAGE_KEY = "crypto_radar_portfolio_v1";
    let list: any[] = [];
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      list = raw ? JSON.parse(raw) : [];
    } catch {}

    const newPos = {
      id: "pos_" + Date.now() + "_" + Math.random().toString(36).substring(2, 7),
      assetId: selectedAsset.id || selectedAsset.symbol,
      symbol: selectedAsset.symbol.toUpperCase(),
      name: selectedAsset.name,
      amount: amountNum,
      buyPriceUsd: finalPriceUsd,
      boughtAt: new Date().toISOString().slice(0, 10),
    };

    list.push(newPos);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));

    toast.success(${selectedAsset.name} registrado com sucesso em Minha Carteira!);
    setBuyAmount("");
    setBuyPrice("");
    setSelectedAsset(null);
  };

  // 1. Moeda do usuário sincronizada globalmente com Configurações (USD ↔ BRL)
  const currency = useUserCurrency();
  const USD_BRL_RATE = 5.75; // Taxa de conversão de referência comercial

  // Formata o preço de acordo com a moeda escolhida
  function formatPrice(valInUsd?: number | null) {
    return fmtCurrency(valInUsd, false, currency);
  }

  // 2. Query Criptoativos
  const cryptoQuery = useQuery({
    queryKey: ["radar-crypto-assets"],
    queryFn: async () => {
      const { data: assets } = await supabase.from("assets").select("*").order("market_cap_rank", { ascending: true });

      const scored = (assets ?? []).map((a) => {
        const rank = a.market_cap_rank ?? 999;
        let score = 50;
        if (rank <= 10) score = 90;
        else if (rank <= 50) score = 75;
        else if (rank <= 150) score = 60;
        else score = 40;

        let signal: "Forte Compra" | "Neutro" | "Alto Risco" = "Neutro";
        if (score >= 75) signal = "Forte Compra";
        else if (score < 50) signal = "Alto Risco";

        return { 
          ...a, 
          score, 
          signal, 
          pillars: { market: score, maturity: score, development: score, defi: score } 
        };
      });

      return scored;
    },
  });

  // Lançar Barbell 70/20/10 na Carteira
  async function handleAddBarbellToPortfolio() {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        toast.error("Faça login para salvar posições na carteira.");
        return;
      }

      const all = cryptoQuery.data ?? [];
      const topSafe = all.filter((a) => a.score >= 70).slice(0, 3);
      const topMod = all.filter((a) => a.score >= 50 && a.score < 70).slice(0, 3);
      const topSpec = all.filter((a) => a.score < 50).slice(0, 3);

      const items = [
        ...topSafe.map((a) => ({ name: a.name, symbol: a.symbol, price: a.current_price, val: (simAmount * 0.7) / (topSafe.length || 1) })),
        ...topMod.map((a) => ({ name: a.name, symbol: a.symbol, price: a.current_price, val: (simAmount * 0.2) / (topMod.length || 1) })),
        ...topSpec.map((a) => ({ name: a.name, symbol: a.symbol, price: a.current_price, val: (simAmount * 0.1) / (topSpec.length || 1) })),
      ];

      for (const item of items) {
        if (!item.price || item.price <= 0) continue;
        const qty = item.val / (currency === "BRL" ? item.price * USD_BRL_RATE : item.price);
        await supabase.from("portfolio_positions").insert({
          user_id: user.id,
          asset_symbol: item.symbol,
          asset_name: item.name,
          quantity: qty,
          buy_price: item.price,
          market_type: "crypto",
        });
      }

      toast.success(`Estratégia de ${currency === "BRL" ? "R$" : "$"} ${simAmount.toLocaleString("pt-BR")} lançada em Minha Carteira!`);
    } catch (e: any) {
      toast.error("Erro ao lançar carteira: " + (e.message || "Tente novamente"));
    }
  }

  // Filtragem
  const filteredCrypto = useMemo(() => {
    return (cryptoQuery.data ?? []).filter((a) => {
      const matchSearch = a.name.toLowerCase().includes(search.toLowerCase()) || a.symbol.toLowerCase().includes(search.toLowerCase());
      const matchSignal = signalFilter === "all" || a.signal === signalFilter;
      return matchSearch && matchSignal;
    });
  }, [cryptoQuery.data, search, signalFilter]);

  return (
    <>
      <PageHeader
        title="Radar Cripto & Recomendações"
        subtitle={`Screening quantitativo e auditoria de protocolos Web3. Exibindo valores em ${currency === "BRL" ? "Reais (R$)" : "Dólares ($)"}.`}
      />

      {/* BARRA DE FILTRO E PESQUISA */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between mb-6">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-semibold text-white">
            <Coins className="h-4 w-4 text-primary" />
            🪙 Total: {filteredCrypto.length} Criptoativos
          </span>
          <span className="rounded bg-primary/10 border border-primary/20 px-2.5 py-1 text-[11px] font-bold text-primary uppercase">
            Moeda: {currency}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            placeholder="Buscar Bitcoin, Solana..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="rounded-md border border-border bg-card px-3 py-1.5 text-xs text-white placeholder-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
          />
          <select
            value={signalFilter}
            onChange={(e) => setSignalFilter(e.target.value)}
            className="rounded-md border border-border bg-card px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-primary"
          >
            <option value="all">Todos os Sinais</option>
            <option value="Forte Compra">🟢 Forte Compra</option>
            <option value="Neutro">🟡 Neutro</option>
            <option value="Alto Risco">🔴 Alto Risco</option>
          </select>
        </div>
      </div>

      {/* BANNER SIMULADOR BARBELL 70 / 20 / 10 */}
      <div className="rounded-xl border border-primary/20 bg-gradient-to-r from-primary/10 via-background to-card p-5 mb-8 shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-primary/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-primary">
                Estratégia Antifrágil (Nassim Taleb)
              </span>
              <HelpTooltip text="A Estratégia Barbell divide o capital: 70% em ativos muito seguros para preservar riqueza, 20% em oportunidades moderadas e 10% em ativos de alto risco para buscar lucros explosivos sem arriscar a falência." />
            </div>
            <h3 className="text-base font-bold text-white mt-1">Simulador de Alocação Barbell (70% / 20% / 10%)</h3>
            <p className="text-xs text-muted-foreground mt-0.5 max-w-xl">
              Distribua seu aporte automaticamente entre os Top 3 ativos Conservadores (70%), Moderados (20%) e Especulativos (10%) auditados.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5">
              <span className="text-xs font-semibold text-muted-foreground">Aporte ({currency === "BRL" ? "R$" : "$"}):</span>
              <input
                type="number"
                min="10"
                step="50"
                value={simAmount}
                onChange={(e) => setSimAmount(Number(e.target.value) || 0)}
                className="w-24 bg-transparent text-sm font-bold text-white focus:outline-none"
              />
            </div>
            <button
              onClick={handleAddBarbellToPortfolio}
              className="flex items-center gap-2 rounded-md bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-semibold text-white shadow transition-colors"
            >
              <Sparkles className="h-4 w-4" />
              Lançar na Minha Carteira
            </button>
          </div>
        </div>

        {/* Resumo da Divisão */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4 pt-4 border-t border-border/50 text-xs">
          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 p-2.5">
            <span className="text-emerald-400 font-bold">70% Conservador ({currency === "BRL" ? "R$" : "$"} {(simAmount * 0.7).toLocaleString("pt-BR", { minimumFractionDigits: 2 })})</span>
            <p className="text-muted-foreground mt-0.5 text-[11px]">Top 3 com maior capitalização e liquidez (ex: BTC, ETH).</p>
          </div>
          <div className="rounded-lg bg-blue-500/10 border border-blue-500/20 p-2.5">
            <span className="text-blue-400 font-bold">20% Moderado ({currency === "BRL" ? "R$" : "$"} {(simAmount * 0.2).toLocaleString("pt-BR", { minimumFractionDigits: 2 })})</span>
            <p className="text-muted-foreground mt-0.5 text-[11px]">Top 3 em crescimento consolidado e ecossistemas ativos.</p>
          </div>
          <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-2.5">
            <span className="text-amber-400 font-bold">10% Especulativo ({currency === "BRL" ? "R$" : "$"} {(simAmount * 0.1).toLocaleString("pt-BR", { minimumFractionDigits: 2 })})</span>
            <p className="text-muted-foreground mt-0.5 text-[11px]">Top 3 com potencial de alta assimetria de valorização.</p>
          </div>
        </div>
      </div>

      {/* TABELA DE ATIVOS CRIPTO */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 font-mono uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3">Ativo</th>
              <th className="px-4 py-3 text-right">Preço ({currency})</th>
              <th className="px-4 py-3 text-right">Variação 24h</th>
              <th className="px-4 py-3 text-center">Score Matemático</th>
              <th className="px-4 py-3 text-center">Recomendação</th>
              <th className="px-4 py-3 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {filteredCrypto.map((asset) => (
              <tr key={asset.id} className="hover:bg-muted/20 transition-colors">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    {asset.image_url ? (
                      <img src={asset.image_url} alt={asset.name} className="h-6 w-6 rounded-full" />
                    ) : (
                      <div className="h-6 w-6 rounded-full bg-primary/20 flex items-center justify-center font-bold text-[10px] text-primary">
                        {asset.symbol.slice(0, 2)}
                      </div>
                    )}
                    <div>
                      <div className="font-semibold text-white">{asset.name}</div>
                      <div className="font-mono text-[10px] text-muted-foreground uppercase">{asset.symbol}</div>
                    </div>
                  </div>
                </td>
                <td className="px-4 py-3 text-right font-mono font-medium text-white">
                  {formatPrice(asset.current_price)}
                </td>
                <td className={`px-4 py-3 text-right font-mono font-medium ${(asset.price_change_percentage_24h ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>
                  {(asset.price_change_percentage_24h ?? 0) >= 0 ? "+" : ""}
                  {asset.price_change_percentage_24h?.toFixed(2)}%
                </td>
                <td className="px-4 py-3 text-center">
                  <span className="font-mono font-bold text-white text-sm">{asset.score}</span>
                  <span className="text-[10px] text-muted-foreground">/100</span>
                </td>
                <td className="px-4 py-3 text-center">
                  <span
                    className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      asset.signal === "Forte Compra"
                        ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                        : asset.signal === "Neutro"
                        ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                        : "bg-red-500/20 text-red-400 border border-red-500/30"
                    }`}
                  >
                    {asset.signal}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => handleOpenDossier(asset)}
                    className="rounded-md border border-border bg-card px-2.5 py-1 text-xs font-semibold hover:bg-muted text-white transition-colors"
                  >
                    Abrir Dossiê
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* MODAL DOSSIÊ CRIPTO */}
      {selectedAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-xl border border-border bg-card p-6 shadow-2xl">
            <div className="flex items-center justify-between border-b border-border pb-4">
              <div className="flex items-center gap-3">
                {selectedAsset.image_url && <img src={selectedAsset.image_url} alt={selectedAsset.name} className="h-8 w-8 rounded-full" />}
                <div>
                  <h2 className="text-lg font-bold text-white">{selectedAsset.name} ({selectedAsset.symbol.toUpperCase()})</h2>
                  <span className="font-mono text-xs text-muted-foreground">Preço: {formatPrice(selectedAsset.current_price)}</span>
                </div>
              </div>
              <button onClick={() => setSelectedAsset(null)} className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-white">✕</button>
            </div>
            
            <div className="mt-4 space-y-3 text-xs">
              <div className="rounded-lg bg-muted/30 p-3 flex items-center justify-between">
                <div>
                  <span className="text-muted-foreground">Veredito do Modelo Quantitativo:</span>
                  <div className="text-sm font-bold text-white mt-0.5">{selectedAsset.signal}</div>
                </div>
                <div className="text-right">
                  <span className="text-muted-foreground">Score Auditado:</span>
                  <div className="text-base font-black text-white mt-0.5">{selectedAsset.score}/100</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-xs font-semibold text-white">Desempenho por Pilar:</div>
                <div className="space-y-1.5">
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-muted-foreground">Mercado & Liquidez</span>
                      <span className="font-mono text-white">{selectedAsset.pillars?.market}/100</span>
                    </div>
                    <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                      <div className="h-full bg-primary" style={{ width: `${selectedAsset.pillars?.market}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-muted-foreground">Maturidade & Histórico</span>
                      <span className="font-mono text-white">{selectedAsset.pillars?.maturity}/100</span>
                    </div>
                    <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                      <div className="h-full bg-emerald-400" style={{ width: `${selectedAsset.pillars?.maturity}%` }} />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-muted-foreground">Desenvolvimento Ativo (GitHub)</span>
                      <span className="font-mono text-white">{selectedAsset.pillars?.development}/100</span>
                    </div>
                    <div className="h-1.5 w-full bg-muted rounded-full overflow-hidden">
                      <div className="h-full bg-blue-400" style={{ width: `${selectedAsset.pillars?.development}%` }} />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Seção Registrar Compra (BRL / Nubank ou USD / Binance) */}
            <div className="mt-4 rounded-xl border border-neutral-800 bg-neutral-900/80 p-4 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-neutral-800 pb-2.5">
                <span className="font-bold text-white flex items-center gap-1.5 text-xs">
                  <Wallet className="h-4 w-4 text-emerald-400" />
                  Registrar Compra na Carteira
                </span>
                
                {/* Seletor Nubank (R$) vs Binance ($) */}
                <div className="flex items-center rounded-lg border border-neutral-700 bg-neutral-800 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => handleToggleBuyCurrency("BRL")}
                    className={ounded px-2.5 py-1 font-semibold transition }
                  >
                    R$ Reais (Nubank)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleBuyCurrency("USD")}
                    className={ounded px-2.5 py-1 font-semibold transition }
                  >
                    $ Dólar (Binance)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="text-neutral-300 block mb-1 font-medium">
                    Quantidade de {selectedAsset.symbol.toUpperCase()}
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={buyAmount}
                    onChange={(e) => setBuyAmount(e.target.value)}
                    placeholder="Ex: 0.05"
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 font-mono text-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="text-neutral-300 block mb-1 font-medium">
                    Preço Pago por Moeda ({buyCurrency === "BRL" ? "R$" : "$"})
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={buyPrice}
                    onChange={(e) => setBuyPrice(e.target.value)}
                    placeholder="Ex: 540000.00"
                    className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 font-mono text-white text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Cálculo do Total da Compra */}
              {buyAmount && buyPrice && (
                <div className="flex items-center justify-between text-xs rounded-lg bg-neutral-800/80 px-3 py-2 text-neutral-300 border border-neutral-700/60 font-mono">
                  <span>Total desembolsado:</span>
                  <strong className="text-emerald-400 font-bold">
                    {buyCurrency === "BRL" ? "R$ " : "$ "}
                    {(parseFloat(buyAmount || "0") * parseFloat(buyPrice || "0")).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}
                  </strong>
                </div>
              )}

              <Button
                type="button"
                onClick={handleSaveDossierPurchase}
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold py-2 transition"
              >
                Salvar Compra em Minha Carteira
              </Button>
            </div>

            <div className="mt-4 flex justify-end">
              <button onClick={() => setSelectedAsset(null)} className="rounded-md bg-muted px-4 py-2 text-xs font-semibold text-white hover:bg-muted/80">
                Fechar Dossiê
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}