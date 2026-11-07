import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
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
} from "lucide-react";
import {
  B3Stock,
  B3Category,
  getB3Assets,
  fetchOfficialSelicRate,
  calculateGrahamPrice,
  calculateBazinPrice,
  saveCustomB3Asset,
  removeCustomB3Asset,
  syncCustomB3WithCloud,
  createDynamicB3Stock,
} from "@/lib/b3";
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
  const [assets, setAssets] = useState<B3Stock[]>([]);
  const [selicRate, setSelicRate] = useState<number>(13.75);
  const [search, setSearch] = useState("");
  const [selectedFilter, setSelectedFilter] = useState<"ALL" | "DIVIDENDOS" | "FIIS" | "BEST" | "GRAHAM">("ALL");
  const [selectedAsset, setSelectedAsset] = useState<B3Stock | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Modal para adicionar nova ação que não estava no catálogo
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [customTicker, setCustomTicker] = useState("");
  const [customName, setCustomName] = useState("");
  const [customCategory, setCustomCategory] = useState<B3Category>("AÇÃO");
  const [customSector, setCustomSector] = useState("Bancos");
  const [customPrice, setCustomPrice] = useState("");
  const [customDy, setCustomDy] = useState("");

  // Estado do modal de compra
  const [buyAmount, setBuyAmount] = useState<string>("");
  const [buyPrice, setBuyPrice] = useState<string>("");
  const [buyDate, setBuyDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [isSaving, setIsSaving] = useState(false);

  // Inicializa dados e busca taxa Selic oficial
  useEffect(() => {
    syncCustomB3WithCloud().then(() => {
      setAssets(getB3Assets());
    });
    fetchOfficialSelicRate().then((rate) => setSelicRate(rate));
  }, []);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      const rate = await fetchOfficialSelicRate();
      setSelicRate(rate);
      await syncCustomB3WithCloud();
      setAssets(getB3Assets());
      toast.success("Indicadores e cotações atualizados!");
    } catch {
      toast.error("Erro ao atualizar cotações.");
    } finally {
      setIsRefreshing(false);
    }
  };

  // Filtragem
  const filteredAssets = useMemo(() => {
    return assets.filter((asset) => {
      const matchesSearch =
        asset.ticker.toLowerCase().includes(search.toLowerCase()) ||
        asset.name.toLowerCase().includes(search.toLowerCase()) ||
        asset.sector.toLowerCase().includes(search.toLowerCase());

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
  }, [assets, search, selectedFilter]);

  // Se o usuário digitou uma busca que não deu nenhum resultado
  const hasNoResults = search.trim().length > 0 && filteredAssets.length === 0;

  // Ativo Destaque da B3 (Alpha Pick: maior score e margem de segurança)
  const topAlphaB3 = useMemo(() => {
    if (assets.length === 0) return null;
    return [...assets].sort((a, b) => b.score - a.score)[0];
  }, [assets]);

  // Abrir Dossiê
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
      toast.error("Informe uma quantidade válida de cotas/ações.");
      return;
    }
    if (isNaN(prc) || prc <= 0) {
      toast.error("Informe um preço de compra válido.");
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
        buyPriceUsd: prc, // Armazena o valor informado em R$
        buyCurrency: "BRL",
        date: buyDate,
      };

      const updated = [newPos, ...currentList];
      saveStoredPortfolio(updated);
      await syncPortfolioWithCloud();

      toast.success(
        `${qty}x ${selectedAsset.ticker} adicionado à sua carteira com sucesso!`
      );
      setSelectedAsset(null);
    } catch {
      toast.error("Falha ao salvar ativo na carteira.");
    } finally {
      setIsSaving(false);
    }
  };

  // Abrir modal de criação dinâmica
  const handleOpenAddCustom = (prefilledTicker?: string) => {
    const tick = (prefilledTicker || search || "").toUpperCase().trim();
    setCustomTicker(tick);
    setCustomName("");
    setCustomPrice("");
    setCustomDy("6.0");
    setCustomCategory(tick.endsWith("11") ? "FII" : "AÇÃO");
    setCustomSector(tick.endsWith("11") ? "Imobiliário" : "Bancos");
    setIsAddModalOpen(true);
  };

  // Salvar ativo customizado no radar
  const handleSaveCustomAsset = (e: React.FormEvent) => {
    e.preventDefault();
    const tick = customTicker.toUpperCase().trim();
    const prc = parseFloat(customPrice);
    const dy = parseFloat(customDy) || 0;

    if (!tick) {
      toast.error("Informe o código do ticker (ex: CMIG4, KLBN11).");
      return;
    }
    if (isNaN(prc) || prc <= 0) {
      toast.error("Informe a cotação aproximada em R$.");
      return;
    }

    const created = createDynamicB3Stock({
      ticker: tick,
      name: customName || tick,
      category: customCategory,
      sector: customSector,
      current_price: prc,
      dividend_yield: dy,
    });

    saveCustomB3Asset(created);
    setAssets(getB3Assets());
    setIsAddModalOpen(false);
    setSearch("");
    toast.success(`${created.ticker} foi fixado no seu Radar B3 com sucesso!`);
  };

  // Remover ativo customizado do radar
  const handleRemoveCustom = (ticker: string) => {
    removeCustomB3Asset(ticker);
    setAssets(getB3Assets());
    toast.info(`${ticker} removido do seu Radar B3.`);
  };

  return (
    <div className="space-y-6">
      {/* CABEÇALHO EXECUTIVO INSTITUCIONAL */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between border-b border-border/40 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <Landmark className="h-4 w-4" />
            </span>
            <span className="text-xs font-mono tracking-widest text-emerald-400 uppercase font-semibold">
              Módulo B3 & Bolsa Brasileira
            </span>
          </div>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            Mercado B3 & Dividendos Institucionais
          </h1>
          <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
            Estratégia quantitativa inspirada nos mestres da Bolsa:{" "}
            <span className="text-foreground font-medium">Benjamin Graham</span> (Margem de Segurança),{" "}
            <span className="text-foreground font-medium">Décio Bazin</span> (Preço Teto 6%) e{" "}
            <span className="text-foreground font-medium">Luiz Barsi</span> (Setores Perenes BEST).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => handleOpenAddCustom()}
            className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs h-9 gap-1.5 font-semibold"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Adicionar Ação/FII
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing}
            className="border-border/60 hover:bg-muted text-xs h-9 gap-1.5"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        </div>
      </div>

      {/* TICKER MACRO BRASIL (SELIC, CDI, IBOV, IFIX) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-emerald-400">
            <span>SELIC META OFICIAL</span>
            <span className="rounded bg-emerald-500/20 px-1 py-0.5 text-[9px] font-bold">BCB LIVE</span>
          </div>
          <div className="mt-1.5 text-xl font-bold font-mono text-foreground">
            {selicRate.toFixed(2)}% <span className="text-xs font-normal text-muted-foreground">a.a.</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">Taxa básica da economia brasileira</div>
        </div>

        <div className="rounded-xl border border-border/50 bg-card/60 p-3.5">
          <div className="text-[11px] font-mono text-muted-foreground">CDI ESTIMADO</div>
          <div className="mt-1.5 text-xl font-bold font-mono text-foreground">
            {(selicRate - 0.10).toFixed(2)}% <span className="text-xs font-normal text-muted-foreground">a.a.</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">Rendimento referência da Renda Fixa</div>
        </div>

        <div className="rounded-xl border border-border/50 bg-card/60 p-3.5">
          <div className="text-[11px] font-mono text-muted-foreground">IBOVESPA (IBOV)</div>
          <div className="mt-1.5 text-xl font-bold font-mono text-foreground">
            128.450 <span className="text-xs text-emerald-400 font-normal">+0.48%</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">Índice principal de Ações B3</div>
        </div>

        <div className="rounded-xl border border-border/50 bg-card/60 p-3.5">
          <div className="text-[11px] font-mono text-muted-foreground">IFIX (FIIs)</div>
          <div className="mt-1.5 text-xl font-bold font-mono text-foreground">
            3.342 <span className="text-xs text-emerald-400 font-normal">+0.22%</span>
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">Índice de Fundos Imobiliários</div>
        </div>
      </div>

      {/* CARD DESTAQUE ALPHA DA B3 */}
      {topAlphaB3 && (
        <div className="relative overflow-hidden rounded-2xl border border-emerald-500/30 bg-gradient-to-r from-emerald-950/40 via-card to-card p-5 sm:p-6 shadow-lg">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-mono font-bold text-emerald-400 border border-emerald-500/30">
                  <Sparkles className="h-3 w-3" /> DESTAQUE ALPHA B3 & BARSI
                </span>
                <span className="text-xs font-mono text-muted-foreground">Setor Perene BEST</span>
              </div>
              <div className="flex flex-wrap items-baseline gap-3">
                <h2 className="text-2xl font-bold text-foreground">
                  {topAlphaB3.ticker} <span className="text-base font-normal text-muted-foreground">({topAlphaB3.name})</span>
                </h2>
                <span className="text-2xl font-bold font-mono text-emerald-400">
                  R$ {topAlphaB3.current_price.toFixed(2)}
                </span>
                <span className="text-xs font-mono text-emerald-400 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded">
                  DY {topAlphaB3.dividend_yield.toFixed(1)}% a.a.
                </span>
              </div>
              <p className="max-w-2xl text-xs text-muted-foreground sm:text-sm">
                Empresa líder com múltiplos atrativos. Negocia com{" "}
                <strong className="text-emerald-400">
                  {topAlphaB3.bazin_upside > 0 ? `+${topAlphaB3.bazin_upside}%` : "0%"} de margem até o Preço Teto Bazin
                </strong>{" "}
                (R$ {topAlphaB3.bazin_price.toFixed(2)}) e Preço Justo Graham de R$ {topAlphaB3.graham_price.toFixed(2)}.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-xl border border-border/60 bg-background/80 p-3 text-center min-w-[100px]">
                <div className="text-[10px] font-mono text-muted-foreground uppercase">Score Institucional</div>
                <div className="text-xl font-bold font-mono text-emerald-400">{topAlphaB3.score}/100</div>
              </div>
              <Button
                onClick={() => handleOpenDossier(topAlphaB3)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold gap-1.5 h-11 px-5"
              >
                <PlusCircle className="h-4 w-4" />
                Dossiê & Comprar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* BARRA DE FILTROS E BUSCA */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              variant={selectedFilter === "ALL" ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedFilter("ALL")}
              className="text-xs h-8"
            >
              Todos ({assets.length})
            </Button>
            <Button
              variant={selectedFilter === "DIVIDENDOS" ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedFilter("DIVIDENDOS")}
              className="text-xs h-8 gap-1"
            >
              <DollarSign className="h-3 w-3" />
              Vacas Leiteiras (DY ≥ 6%)
            </Button>
            <Button
              variant={selectedFilter === "FIIS" ? "default" : "outline"}
              size="sm"
              onClick={() => setSelectedFilter("FIIS")}
              className="text-xs h-8 gap-1"
            >
              <Building2 className="h-3 w-3" />
              FIIs (Imobiliário)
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

          <div className="relative w-full sm:w-80">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Buscar ticker (ex: CMIG4, KLBN11, PRIO3...)"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-border bg-card pl-9 pr-3 py-1.5 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary font-mono"
            />
          </div>
        </div>

        {/* BANNER SE NÃO ENCONTRAR NA BUSCA */}
        {hasNoResults && (
          <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary shrink-0">
                <Search className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-bold text-foreground">
                  Nenhum resultado para "{search.toUpperCase()}".
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Deseja adicionar <strong>{search.toUpperCase()}</strong> ao seu catálogo da B3 e calcular os múltiplos agora?
                </div>
              </div>
            </div>
            <Button
              onClick={() => handleOpenAddCustom(search)}
              className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs h-9 px-4 shrink-0 gap-1.5"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              Cadastrar {search.toUpperCase()} no Radar
            </Button>
          </div>
        )}
      </div>

      {/* TABELA DE ATIVOS INSTITUCIONAL B3 */}
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-border bg-muted/40 font-mono text-[11px] uppercase text-muted-foreground">
            <tr>
              <th className="py-3 px-4">Ticker / Empresa</th>
              <th className="py-3 px-4">Setor</th>
              <th className="py-3 px-4 text-right">Preço Atual</th>
              <th className="py-3 px-4 text-right">DY 12M</th>
              <th className="py-3 px-4 text-right">Preço Graham</th>
              <th className="py-3 px-4 text-right">Teto Bazin (6%)</th>
              <th className="py-3 px-4 text-right">P/L & P/VP</th>
              <th className="py-3 px-4 text-center">Score B3</th>
              <th className="py-3 px-4 text-center">Sinal</th>
              <th className="py-3 px-4 text-right">Ação</th>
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
                          {asset.is_best_sector && asset.category === "AÇÃO" && (
                            <span className="rounded bg-emerald-500/10 px-1 py-0.2 text-[9px] font-bold text-emerald-400 border border-emerald-500/20" title="Setor Perene BEST (Luiz Barsi)">
                              BEST
                            </span>
                          )}
                          {asset.is_custom && (
                            <span className="rounded bg-amber-500/10 px-1 py-0.2 text-[9px] font-bold text-amber-400 border border-amber-500/20" title="Ativo adicionado por você">
                              MEU ATIVO
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] text-muted-foreground truncate max-w-[140px]">
                          {asset.name}
                        </span>
                      </div>
                    </div>
                  </td>

                  <td className="py-3 px-4 text-muted-foreground text-[11px]">
                    {asset.sector}
                  </td>

                  <td className="py-3 px-4 text-right font-mono font-bold text-foreground">
                    R$ {asset.current_price.toFixed(2)}
                    {asset.change_24h !== 0 && (
                      <span
                        className={`block text-[10px] font-normal ${
                          asset.change_24h >= 0 ? "text-emerald-400" : "text-rose-400"
                        }`}
                      >
                        {asset.change_24h >= 0 ? `+${asset.change_24h}%` : `${asset.change_24h}%`}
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
                    {asset.graham_price > 0 ? (
                      <>
                        <span className="font-bold text-foreground">R$ {asset.graham_price.toFixed(2)}</span>
                        <span
                          className={`block text-[10px] font-semibold ${
                            isGrahamDiscount ? "text-emerald-400" : "text-muted-foreground"
                          }`}
                        >
                          {isGrahamDiscount ? `+${asset.graham_upside}% margem` : "Preço justo atingido"}
                        </span>
                      </>
                    ) : (
                      <span className="text-muted-foreground text-[11px]">N/A (FII)</span>
                    )}
                  </td>

                  <td className="py-3 px-4 text-right font-mono">
                    {asset.bazin_price > 0 ? (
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
                        Dossiê & Comprar
                      </Button>
                      {asset.is_custom && (
                        <button
                          onClick={() => handleRemoveCustom(asset.ticker)}
                          title="Remover do meu Radar"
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

      {/* MODAL PARA CADASTRAR AÇÃO/FII QUE NÃO ESTAVA NO CATÁLOGO */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl">
            <button
              onClick={() => setIsAddModalOpen(false)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-3 border-b border-border/40 pb-4">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                <BookmarkCheck className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-lg font-bold text-foreground">Fixar Ativo no Radar B3</h3>
                <p className="text-xs text-muted-foreground">
                  Cadastre o ticker que você comprou no Nubank ou deseja monitorar
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveCustomAsset} className="mt-4 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-muted-foreground font-medium block mb-1">
                    Código do Ticker
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Ex: CMIG4, KLBN11"
                    value={customTicker}
                    onChange={(e) => setCustomTicker(e.target.value.toUpperCase())}
                    className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-mono font-bold text-foreground uppercase focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="text-[11px] text-muted-foreground font-medium block mb-1">
                    Tipo do Ativo
                  </label>
                  <select
                    value={customCategory}
                    onChange={(e) => setCustomCategory(e.target.value as B3Category)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="AÇÃO">Ação (B3)</option>
                    <option value="FII">FII (Fundo Imobiliário)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="text-[11px] text-muted-foreground font-medium block mb-1">
                  Nome da Empresa / Fundo
                </label>
                <input
                  type="text"
                  placeholder="Ex: Cemig Distribuição ou Klabin S.A."
                  value={customName}
                  onChange={(e) => setCustomName(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] text-muted-foreground font-medium block mb-1">
                    Preço Atual de Tela (R$)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    placeholder="Ex: 10.45"
                    value={customPrice}
                    onChange={(e) => setCustomPrice(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-mono font-bold text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>

                <div>
                  <label className="text-[11px] text-muted-foreground font-medium block mb-1">
                    Dividend Yield Anual (DY %)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    placeholder="Ex: 7.5"
                    value={customDy}
                    onChange={(e) => setCustomDy(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-mono font-bold text-emerald-400 focus:outline-none focus:ring-1 focus:ring-primary"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] text-muted-foreground font-medium block mb-1">
                  Setor Econômico
                </label>
                <input
                  type="text"
                  placeholder="Ex: Energia Elétrica, Papel & Celulose, Bancos..."
                  value={customSector}
                  onChange={(e) => setCustomSector(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setIsAddModalOpen(false)}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs gap-1.5"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Salvar no Radar B3
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE DOSSIÊ FUNDAMENTALISTA & REGISTRO DE COMPRA */}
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

            {/* Cabeçalho do Dossiê */}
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
                  <span>•</span>
                  <span>Cotação: <strong className="font-mono text-emerald-400">R$ {selectedAsset.current_price.toFixed(2)}</strong></span>
                  <span>•</span>
                  <span>DY 12M: <strong className="font-mono text-emerald-400">{selectedAsset.dividend_yield.toFixed(1)}%</strong></span>
                </div>
              </div>
            </div>

            {/* Métricas Graham e Bazin */}
            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                <div className="text-[10px] font-mono text-muted-foreground">PREÇO JUSTO GRAHAM</div>
                <div className="mt-1 text-sm font-bold font-mono text-foreground">
                  {selectedAsset.graham_price > 0 ? `R$ ${selectedAsset.graham_price.toFixed(2)}` : "N/A (FII)"}
                </div>
                <div className="text-[10px] text-emerald-400 font-mono">
                  {selectedAsset.graham_upside > 0 ? `+${selectedAsset.graham_upside}% de margem` : ""}
                </div>
              </div>

              <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                <div className="text-[10px] font-mono text-muted-foreground">PREÇO TETO BAZIN</div>
                <div className="mt-1 text-sm font-bold font-mono text-foreground">
                  R$ {selectedAsset.bazin_price.toFixed(2)}
                </div>
                <div className="text-[10px] text-emerald-400 font-mono">
                  {selectedAsset.bazin_upside > 0 ? `+${selectedAsset.bazin_upside}% de margem` : ""}
                </div>
              </div>

              <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                <div className="text-[10px] font-mono text-muted-foreground">P/L & P/VP</div>
                <div className="mt-1 text-sm font-bold font-mono text-foreground">
                  {selectedAsset.pl > 0 ? `${selectedAsset.pl.toFixed(1)}x` : "-"} / {selectedAsset.pvp.toFixed(2)}x
                </div>
                <div className="text-[10px] text-muted-foreground">Múltiplos de valor</div>
              </div>

              <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
                <div className="text-[10px] font-mono text-muted-foreground">ROE & MARGEM LÍQ.</div>
                <div className="mt-1 text-sm font-bold font-mono text-foreground">
                  {selectedAsset.roe.toFixed(1)}% / {selectedAsset.margem_liquida.toFixed(1)}%
                </div>
                <div className="text-[10px] text-muted-foreground">Rentabilidade líquida</div>
              </div>
            </div>

            {/* Rationale dos Investidores */}
            <div className="mt-4 rounded-xl border border-border/60 bg-muted/10 p-4">
              <h4 className="text-xs font-mono uppercase tracking-wider text-muted-foreground font-semibold flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
                Por que grandes investidores compram {selectedAsset.ticker}:
              </h4>
              <ul className="mt-2.5 space-y-1.5 text-xs text-foreground/90">
                {selectedAsset.rationale.map((r, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                    <span>{r}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-3 flex items-center gap-2 pt-2 border-t border-border/40 text-[11px] text-muted-foreground">
                <span>Conferir cotação e RI oficial:</span>
                <a
                  href={`https://statusinvest.com.br/${selectedAsset.category === "FII" ? "fundos-imobiliarios" : "acoes"}/${selectedAsset.ticker.toLowerCase()}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline flex items-center gap-1 font-semibold"
                >
                  Status Invest <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            {/* Formulário de Registro de Compra na Carteira */}
            <form onSubmit={handleAddPurchase} className="mt-5 rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-mono uppercase tracking-wider text-primary font-bold flex items-center gap-1.5">
                  <PlusCircle className="h-4 w-4" />
                  Registrar Compra na Carteira (R$)
                </h4>
                <span className="text-[10px] font-mono text-muted-foreground">
                  Sincronização em Nuvem Automática
                </span>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="text-[11px] text-muted-foreground font-medium block mb-1">
                    Quantidade de Cotas/Ações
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
                    Preço Unitário Pago (R$)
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
                  Total da operação:{" "}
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
    </div>
  );
}
