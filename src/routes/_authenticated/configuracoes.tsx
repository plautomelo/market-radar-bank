import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect } from "react";
import { toast } from "sonner";
import {
  Settings,
  Sliders,
  DollarSign,
  Shield,
  Download,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Sparkles,
  Cloud,
  RefreshCw,
} from "lucide-react";
import { HelpTooltip } from "@/components/HelpTooltip";
import { Button } from "@/components/ui/button";
import { useIsAdmin, syncPortfolioWithCloud } from "@/lib/data";

export const Route = createFileRoute("/_authenticated/configuracoes")({
  component: ConfiguracoesPage,
});

const CONFIG_STORAGE_KEY = "crypto_radar_user_settings_v1";

interface UserSettings {
  currency: "USD" | "BRL";
  maturityYears: number;
  weightMarket: number;
  weightMaturity: number;
  weightGithub: number;
  weightDefi: number;
}

const defaultSettings: UserSettings = {
  currency: "USD",
  maturityYears: 2,
  weightMarket: 30,
  weightMaturity: 25,
  weightGithub: 25,
  weightDefi: 20,
};

function ConfiguracoesPage() {
  const me = useIsAdmin();
  const [settings, setSettings] = useState<UserSettings>(defaultSettings);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CONFIG_STORAGE_KEY);
      if (raw) setSettings(JSON.parse(raw));
    } catch {
      // fallback default
    }
  }, []);

  const totalWeight =
    settings.weightMarket +
    settings.weightMaturity +
    settings.weightGithub +
    settings.weightDefi;

  const isBalanced = totalWeight === 100;

  const handleResetBalanced = () => {
    setSettings({
      ...settings,
      weightMarket: 30,
      weightMaturity: 25,
      weightGithub: 25,
      weightDefi: 20,
    });
  };

  const handleSave = () => {
    localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(settings));
    setSaved(true);
    setTimeout(() => {
      window.location.reload();
    }, 600);
  };

  const handleExportPortfolio = () => {
    try {
      const raw = localStorage.getItem("crypto_radar_portfolio_v1");
      const list = raw ? JSON.parse(raw) : [];
      if (list.length === 0) {
        alert("Sua carteira ainda não possui ativos registrados para exportar.");
        return;
      }
      const csvContent =
        "data:text/csv;charset=utf-8," +
        "Ativo,Simbolo,Quantidade,PrecoPagoUSD,Data\n" +
        list.map((e: any) => `${e.name},${e.symbol},${e.amount},${e.buyPriceUsd},${e.boughtAt}`).join("\n");
      const encodedUri = encodeURI(csvContent);
      const link = document.createElement("a");
      link.setAttribute("href", encodedUri);
      link.setAttribute("download", `minha_carteira_cripto_${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (e) {
      console.error(e);
    }
  };

  const handleClearPortfolio = () => {
    if (confirm("Tem certeza que deseja apagar todas as compras registradas na sua carteira? Essa ação não pode ser desfeita.")) {
      localStorage.removeItem("crypto_radar_portfolio_v1");
      alert("Carteira zerada com sucesso!");
    }
  };

  const [syncing, setSyncing] = useState(false);
  const handleSyncCloud = async () => {
    setSyncing(true);
    try {
      const items = await syncPortfolioWithCloud();
      toast.success(`Sincronização concluída! ${items.length} ativos sincronizados com a nuvem.`);
    } catch {
      toast.error("Erro ao sincronizar com a nuvem.");
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Settings className="h-6 w-6 text-emerald-400" />
            <h1 className="text-2xl font-bold tracking-tight text-white">
              Configurações da Plataforma
            </h1>
          </div>
          <p className="text-sm text-neutral-400 mt-1">
            Personalize os pesos do algoritmo analítico, moedas de exibição e gerencie seus dados.
          </p>
        </div>

        {saved && (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-3 py-1.5 rounded-lg">
            <CheckCircle2 className="h-4 w-4" /> Configurações salvas com sucesso!
          </span>
        )}
      </header>

      {/* BLOCO 1: CALIBRAÇÃO DO ALGORITMO COM INDICADOR DE 100% */}
      <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-neutral-800 pb-4">
          <div className="flex items-center gap-2">
            <Sliders className="h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-bold text-white">
              Pesos do Score Institucional (0 a 100)
            </h2>
            <HelpTooltip text="Aqui você define o peso de cada matéria na nota final de 0 a 100. A soma recomendada de todos os pilares é 100%." />
          </div>

          <div className="flex items-center gap-3">
            {/* Indicador visual de 100% */}
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                isBalanced
                  ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                  : "bg-amber-500/20 text-amber-400 border border-amber-500/30"
              }`}
            >
              {isBalanced ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertTriangle className="h-3.5 w-3.5" />}
              Soma: {totalWeight}% {isBalanced ? "(Perfeito)" : "(Desbalanceado)"}
            </span>

            {!isBalanced && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleResetBalanced}
                className="text-xs border-neutral-700 hover:bg-neutral-800 text-neutral-300 gap-1.5"
              >
                <RotateCcw className="h-3 w-3" /> Equilibrar 100%
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <div className="flex justify-between text-xs text-neutral-300 mb-1">
              <span className="flex items-center">
                Pilar Mercado (Tamanho e Liquidez)
                <HelpTooltip text="Avalia o valor total da moeda e o volume de negociação diário nas corretoras." />
              </span>
              <strong className="text-white font-mono text-sm">{settings.weightMarket}%</strong>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={settings.weightMarket}
              onChange={(e) => setSettings({ ...settings, weightMarket: Number(e.target.value) })}
              className="w-full h-1.5 bg-neutral-800 rounded-lg accent-emerald-500 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-neutral-300 mb-1">
              <span className="flex items-center">
                Pilar Maturidade (Idade e Histórico)
                <HelpTooltip text="Avalia há quantos anos o projeto existe no mercado e se possui whitepaper/especificação técnica comprovada." />
              </span>
              <strong className="text-white font-mono text-sm">{settings.weightMaturity}%</strong>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={settings.weightMaturity}
              onChange={(e) => setSettings({ ...settings, weightMaturity: Number(e.target.value) })}
              className="w-full h-1.5 bg-neutral-800 rounded-lg accent-emerald-500 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-neutral-300 mb-1">
              <span className="flex items-center">
                Pilar Desenvolvimento (Código GitHub)
                <HelpTooltip text="Mede se os programadores continuam atualizando o código toda semana ou se o projeto foi abandonado." />
              </span>
              <strong className="text-white font-mono text-sm">{settings.weightGithub}%</strong>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={settings.weightGithub}
              onChange={(e) => setSettings({ ...settings, weightGithub: Number(e.target.value) })}
              className="w-full h-1.5 bg-neutral-800 rounded-lg accent-emerald-500 cursor-pointer"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs text-neutral-300 mb-1">
              <span className="flex items-center">
                Pilar DeFi & On-Chain (Adoção Real)
                <HelpTooltip text="Avalia a quantidade de dinheiro e liquidez de investidores trancada nos contratos inteligentes desse ecossistema." />
              </span>
              <strong className="text-white font-mono text-sm">{settings.weightDefi}%</strong>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={settings.weightDefi}
              onChange={(e) => setSettings({ ...settings, weightDefi: Number(e.target.value) })}
              className="w-full h-1.5 bg-neutral-800 rounded-lg accent-emerald-500 cursor-pointer"
            />
          </div>
        </div>
      </div>

      {/* BLOCO 2: PREFERÊNCIAS GERAIS */}
      <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-6 space-y-5">
        <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
          <div className="flex items-center gap-2">
            <DollarSign className="h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-bold text-white">Preferências de Exibição</h2>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-neutral-300 flex items-center mb-1.5">
              Moeda Principal de Referência
              <HelpTooltip text="Moeda utilizada para exibir preços, cotações e o saldo total da sua carteira." />
            </label>
            <select
              value={settings.currency}
              onChange={(e) => setSettings({ ...settings, currency: e.target.value as "USD" | "BRL" })}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
            >
              <option value="USD">Dólar Americano (USD - $)</option>
              <option value="BRL">Real Brasileiro (BRL - R$)</option>
            </select>
          </div>

          <div>
            <label className="text-xs text-neutral-300 flex items-center mb-1.5">
              Tempo Mínimo para "Consolidado"
              <HelpTooltip text="Quantos anos um projeto precisa existir no mercado para ser considerado maduro e estável." />
            </label>
            <select
              value={settings.maturityYears}
              onChange={(e) => setSettings({ ...settings, maturityYears: Number(e.target.value) })}
              className="w-full rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-2 text-xs text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
            >
              <option value={1}>1 Ano de Histórico</option>
              <option value={2}>2 Anos de Histórico (Padrão Recomendado)</option>
              <option value={3}>3 Anos de Histórico (Conservador)</option>
              <option value={5}>5 Anos de Histórico (Ultra-Seguro)</option>
            </select>
          </div>
        </div>
      </div>

      {/* BLOCO 3: GESTÃO DA CARTEIRA & BACKUP */}
      <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-neutral-800 pb-3">
          <div className="flex items-center gap-2">
            <Download className="h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-bold text-white">Dados da Sua Carteira</h2>
            <HelpTooltip text="Exporte seus registros de compra em planilha Excel/CSV para declaração de imposto de renda ou controle pessoal." />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={handleSyncCloud}
            disabled={syncing}
            variant="outline"
            className="text-xs border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 gap-2 font-semibold"
          >
            <Cloud className="h-3.5 w-3.5" />
            {syncing ? "Sincronizando..." : "Sincronizar Nuvem (Desktop ↔ Celular)"}
          </Button>

          <Button
            onClick={handleExportPortfolio}
            variant="outline"
            className="text-xs border-neutral-700 hover:bg-neutral-800 text-neutral-200 gap-2"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            Exportar Carteira (CSV / Excel)
          </Button>

          <Button
            onClick={handleClearPortfolio}
            variant="outline"
            className="text-xs border-red-500/30 text-red-400 hover:bg-red-500/10 gap-2"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Zerar Histórico de Compras
          </Button>
        </div>
      </div>

      {/* BOTÃO SALVAR */}
      <div className="flex justify-end pt-2">
        <Button
          onClick={handleSave}
          className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-6 py-2.5"
        >
          Salvar Todas as Configurações
        </Button>
      </div>
    </div>
  );
}
