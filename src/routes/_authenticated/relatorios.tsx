import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { supabase } from "@/integrations/supabase/client";
import {
  FileText,
  Printer,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Code2,
  TrendingUp,
  ShieldCheck,
  Calendar,
  ExternalLink,
} from "lucide-react";
import { calculateAssetScore } from "@/lib/scoring";
import { fmtUsd, fmtPct } from "@/lib/data";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/_authenticated/relatorios")({
  component: RelatoriosPage,
});

function RelatoriosPage() {
  const [selectedAssetId, setSelectedAssetId] = useState<string>("");

  const { data: assets = [], isLoading: loadingAssets } = useQuery({
    queryKey: ["report_assets_list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("assets")
        .select("id, name, symbol, category, networks(name)")
        .order("name");
      if (error) throw error;
      return data || [];
    },
  });

  // Seleciona Bitcoin por padrão ao carregar
  const activeAssetId = useMemo(() => {
    if (selectedAssetId) return selectedAssetId;
    const btc = assets.find((a) => a.symbol === "BTC");
    return btc?.id || assets[0]?.id || "";
  }, [selectedAssetId, assets]);

  // Carrega dados completos do ativo selecionado
  const { data: assetDetail, isLoading: loadingDetail } = useQuery({
    queryKey: ["report_asset_detail", activeAssetId],
    enabled: Boolean(activeAssetId),
    queryFn: async () => {
      const [assetRes, obsRes, profileRes, repoRes, linksRes, issuesRes] = await Promise.all([
        supabase.from("assets").select("*, networks(name)").eq("id", activeAssetId).single(),
        supabase.from("market_observations").select("*").eq("asset_id", activeAssetId).order("observed_at", { ascending: false }).limit(1).maybeSingle(),
        supabase.from("project_profiles").select("*").eq("asset_id", activeAssetId).maybeSingle(),
        supabase.from("development_repositories").select("*").eq("asset_id", activeAssetId).maybeSingle(),
        supabase.from("protocol_asset_links").select("*, protocols(*)").eq("asset_id", activeAssetId),
        supabase.from("data_quality_issues").select("*").eq("entity_id", activeAssetId),
      ]);

      return {
        asset: assetRes.data,
        market: obsRes.data,
        profile: profileRes.data,
        repo: repoRes.data,
        protocols: (linksRes.data || []).map((l: any) => l.protocols).filter(Boolean),
        issues: issuesRes.data || [],
      };
    },
  });

  const score = useMemo(() => {
    if (!assetDetail?.asset) return null;
    const a = assetDetail.asset;
    const m = assetDetail.market;
    const p = assetDetail.profile;
    const r = assetDetail.repo;
    const totalTvl = assetDetail.protocols.reduce((acc: number, cur: any) => acc + Number(cur.tvl_usd || 0), 0);
    const openIssues = assetDetail.issues.filter((i: any) => i.resolution_status === "open").length;

    return calculateAssetScore({
      name: a.name,
      symbol: a.symbol,
      marketCapUsd: m ? Number(m.market_cap) : null,
      volume24hUsd: m ? Number(m.volume_24h) : null,
      maturityStatus: p?.maturity_status || a.maturity,
      genesisDate: p?.genesis_date,
      hasWhitepaper: Boolean(p?.whitepaper_url),
      githubStars: r?.stars_count,
      githubForks: r?.forks_count,
      githubLastPushed: r?.last_pushed_at,
      defiTvlUsd: totalTvl > 0 ? totalTvl : null,
      openQualityIssuesCount: openIssues,
    });
  }, [assetDetail]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      {/* Barra Superior - Oculta na impressão */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 print:hidden">
        <div>
          <div className="flex items-center gap-2">
            <FileText className="h-6 w-6 text-emerald-400" />
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Relatórios Executivos de Due Diligence
            </h1>
          </div>
          <p className="text-sm text-neutral-400 mt-1">
            Dossiê de análise fundamentalista e tese de investimento quantitativa.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <select
            value={activeAssetId}
            onChange={(e) => setSelectedAssetId(e.target.value)}
            disabled={loadingAssets}
            className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 max-w-xs"
          >
            {assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name} ({a.symbol})
              </option>
            ))}
          </select>

          <Button onClick={handlePrint} className="bg-emerald-600 hover:bg-emerald-500 text-white gap-2">
            <Printer className="h-4 w-4" />
            Imprimir / Salvar PDF
          </Button>
        </div>
      </header>

      {/* Conteúdo do Relatório / Dossiê */}
      {loadingDetail || !assetDetail?.asset || !score ? (
        <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-12 text-center text-neutral-500">
          Gerando dossiê de inteligência do ativo...
        </div>
      ) : (
        <div className="rounded-2xl border border-neutral-800 bg-neutral-900/60 p-8 space-y-8 text-neutral-200 print:border-none print:bg-white print:text-black print:p-0">
          {/* Cabeçalho do Dossiê */}
          <div className="border-b border-neutral-800 pb-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4 print:border-neutral-300">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-3xl font-black text-white print:text-black">
                  {assetDetail.asset.name}
                </h2>
                <span className="font-mono text-sm px-2.5 py-1 rounded bg-neutral-800 text-neutral-300 print:bg-neutral-200 print:text-black">
                  {assetDetail.asset.symbol}
                </span>
                <span className="text-xs text-neutral-400 print:text-neutral-600">
                  Rede: {assetDetail.asset.networks?.name || "Nativa"}
                </span>
              </div>
              <p className="text-xs text-neutral-500 mt-2">
                Relatório gerado em {new Date().toLocaleDateString("pt-BR")} às {new Date().toLocaleTimeString("pt-BR")} • Crypto Radar Intelligence
              </p>
            </div>

            {/* Selo do Sinal */}
            <div className="flex items-center gap-4">
              <div className="text-right">
                <div className="text-xs text-neutral-400 print:text-neutral-600">Score de Oportunidade</div>
                <div className="text-3xl font-black text-emerald-400 print:text-emerald-700">
                  {score.totalScore}<span className="text-sm text-neutral-500">/100</span>
                </div>
              </div>
              <div
                className={`rounded-xl px-4 py-2 text-sm font-black uppercase tracking-wider ${
                  score.signal === "FORTE COMPRA"
                    ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 print:bg-emerald-100 print:text-emerald-800"
                    : score.signal === "COMPRA MODERADA"
                    ? "bg-blue-500/20 text-blue-400 border border-blue-500/30 print:bg-blue-100 print:text-blue-800"
                    : score.signal === "NEUTRO"
                    ? "bg-amber-500/20 text-amber-400 border border-amber-500/30 print:bg-amber-100 print:text-amber-800"
                    : "bg-red-500/20 text-red-400 border border-red-500/30 print:bg-red-100 print:text-red-800"
                }`}
              >
                {score.signal}
              </div>
            </div>
          </div>

          {/* Resumo de Mercado */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="rounded-xl border border-neutral-800 bg-neutral-950/40 p-4 print:border-neutral-300 print:bg-neutral-50">
              <div className="text-xs text-neutral-400 print:text-neutral-600">Preço Atual</div>
              <div className="text-xl font-bold text-white print:text-black mt-1">
                {fmtUsd(assetDetail.market?.price_usd)}
              </div>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-neutral-950/40 p-4 print:border-neutral-300 print:bg-neutral-50">
              <div className="text-xs text-neutral-400 print:text-neutral-600">Capitalização de Mercado</div>
              <div className="text-xl font-bold text-white print:text-black mt-1">
                {fmtUsd(assetDetail.market?.market_cap, true)}
              </div>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-neutral-950/40 p-4 print:border-neutral-300 print:bg-neutral-50">
              <div className="text-xs text-neutral-400 print:text-neutral-600">Volume 24 Horas</div>
              <div className="text-xl font-bold text-white print:text-black mt-1">
                {fmtUsd(assetDetail.market?.volume_24h, true)}
              </div>
            </div>
            <div className="rounded-xl border border-neutral-800 bg-neutral-950/40 p-4 print:border-neutral-300 print:bg-neutral-50">
              <div className="text-xs text-neutral-400 print:text-neutral-600">Variação 24h</div>
              <div
                className={`text-xl font-bold mt-1 ${
                  (assetDetail.market?.price_change_24h ?? 0) >= 0
                    ? "text-emerald-400 print:text-emerald-700"
                    : "text-red-400 print:text-red-700"
                }`}
              >
                {fmtPct(assetDetail.market?.price_change_24h)}
              </div>
            </div>
          </div>

          {/* Breakdown dos 4 Pilares Institucionais */}
          <div>
            <h3 className="text-base font-bold text-white print:text-black mb-4">
              Avaliação dos 4 Pilares Fundamentais
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              {/* Mercado */}
              <div className="rounded-xl border border-neutral-800 p-4 bg-neutral-950/30 print:border-neutral-300">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-neutral-400">Pilar Mercado</span>
                  <TrendingUp className="h-4 w-4 text-emerald-400" />
                </div>
                <div className="text-2xl font-bold text-white print:text-black mt-2">
                  {score.marketScore} <span className="text-xs text-neutral-500">/ 30</span>
                </div>
                <div className="w-full bg-neutral-800 h-1.5 rounded-full mt-3 overflow-hidden">
                  <div
                    className="bg-emerald-500 h-full rounded-full"
                    style={{ width: `${(score.marketScore / 30) * 100}%` }}
                  />
                </div>
              </div>

              {/* Maturidade */}
              <div className="rounded-xl border border-neutral-800 p-4 bg-neutral-950/30 print:border-neutral-300">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-neutral-400">Pilar Maturidade</span>
                  <ShieldCheck className="h-4 w-4 text-blue-400" />
                </div>
                <div className="text-2xl font-bold text-white print:text-black mt-2">
                  {score.fundamentalScore} <span className="text-xs text-neutral-500">/ 25</span>
                </div>
                <div className="w-full bg-neutral-800 h-1.5 rounded-full mt-3 overflow-hidden">
                  <div
                    className="bg-blue-500 h-full rounded-full"
                    style={{ width: `${(score.fundamentalScore / 25) * 100}%` }}
                  />
                </div>
              </div>

              {/* GitHub */}
              <div className="rounded-xl border border-neutral-800 p-4 bg-neutral-950/30 print:border-neutral-300">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-neutral-400">Pilar GitHub & Dev</span>
                  <Code2 className="h-4 w-4 text-purple-400" />
                </div>
                <div className="text-2xl font-bold text-white print:text-black mt-2">
                  {score.devScore} <span className="text-xs text-neutral-500">/ 25</span>
                </div>
                <div className="w-full bg-neutral-800 h-1.5 rounded-full mt-3 overflow-hidden">
                  <div
                    className="bg-purple-500 h-full rounded-full"
                    style={{ width: `${(score.devScore / 25) * 100}%` }}
                  />
                </div>
              </div>

              {/* DeFi */}
              <div className="rounded-xl border border-neutral-800 p-4 bg-neutral-950/30 print:border-neutral-300">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-neutral-400">Pilar On-Chain / DeFi</span>
                  <Layers className="h-4 w-4 text-amber-400" />
                </div>
                <div className="text-2xl font-bold text-white print:text-black mt-2">
                  {score.defiScore} <span className="text-xs text-neutral-500">/ 20</span>
                </div>
                <div className="w-full bg-neutral-800 h-1.5 rounded-full mt-3 overflow-hidden">
                  <div
                    className="bg-amber-500 h-full rounded-full"
                    style={{ width: `${(score.defiScore / 20) * 100}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Tese de Investimento & Justificativas */}
          <div className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-6 print:border-neutral-300 print:bg-neutral-50">
            <h4 className="text-sm font-bold uppercase tracking-wider text-neutral-400 print:text-neutral-700 mb-3">
              Parecer Executivo & Tese Fundamentalista
            </h4>
            <div className="space-y-2">
              {score.rationale.map((r, i) => (
                <div key={i} className="flex items-start gap-2 text-sm text-neutral-300 print:text-black">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0 print:text-emerald-700" />
                  <span>{r}</span>
                </div>
              ))}
            </div>

            <div className="mt-6 pt-4 border-t border-neutral-800 print:border-neutral-300 text-xs text-neutral-400 print:text-neutral-600">
              <strong>Diretriz Estratégica:</strong>{" "}
              {score.signal === "FORTE COMPRA"
                ? "Ativo indicado para estratégia de acumulação gradual (DCA) e posições de longo prazo. Apresenta segurança institucional comprovada e liderança em seu segmento."
                : score.signal === "COMPRA MODERADA"
                ? "Ativo promissor com bons fundamentos técnicos, recomendado para posições balanceadas de carteira com monitoramento periódico."
                : score.signal === "NEUTRO"
                ? "Ativo estável ou de baixa atratividade de valorização no momento. Recomendada a manutenção de posição sem novos aportes relevantes."
                : "Ativo não aprovado nos critérios de diligência ou com inconsistências cadastrais. Risco elevado para alocação de capital institucional."}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}