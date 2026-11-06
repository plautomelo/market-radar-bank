import { createFileRoute, Link } from "@tanstack/react-router";
import { Sprout } from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Longevitys — Investimento de longo prazo em cripto" },
      { name: "description", content: "Pesquise e monitore criptoativos, protocolos DeFi e desenvolvimento com dados reais e rastreáveis." },
      { property: "og:title", content: "Longevitys" },
      { property: "og:description", content: "Longevitys — pesquisa de criptoativos com visão de longevidade e longo prazo." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <main className="terminal-grid flex min-h-screen items-center justify-center px-6">
      <div className="max-w-2xl text-center">
        <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-xl border border-primary/40 bg-card glow">
          <Sprout className="h-7 w-7 text-primary" />
        </div>
        <p className="font-mono text-xs uppercase tracking-[0.3em] text-accent">patrimônio · paciência · longo prazo</p>
        <h1 className="mt-3 text-4xl font-bold tracking-tight md:text-6xl">Longevitys</h1>
        <p className="mt-4 text-muted-foreground">
          Construa patrimônio que dura: análise de fundamentos, maturidade e desenvolvimento para decisões de longo prazo.
          Uso educacional, sem recomendações de investimento.
        </p>
        <Link
          to="/dashboard"
          className="mt-8 inline-flex rounded-md bg-primary px-6 py-3 font-medium text-primary-foreground transition hover:opacity-90"
        >
          Começar
        </Link>
      </div>
    </main>
  );
}
