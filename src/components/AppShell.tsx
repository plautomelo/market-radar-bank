import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  LayoutDashboard, Radar, Database, Layers, GitBranch, Plug, ShieldCheck, FlaskConical, FileText, Settings, LogOut, Menu,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin } from "@/lib/data";
import { cn } from "@/lib/utils";

const live = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/ativos", label: "Radar de Ativos", icon: Radar },
  { to: "/laboratorio", label: "Laboratório", icon: FlaskConical },
  { to: "/relatorios", label: "Minha Carteira", icon: FileText },
  { to: "/protocolos", label: "Protocolos e DeFi", icon: Layers },
  { to: "/desenvolvimento", label: "Desenvolvimento", icon: GitBranch },
  { to: "/qualidade", label: "Qualidade dos Dados", icon: ShieldCheck },
  { to: "/fontes", label: "Fontes de Dados", icon: Plug },
] as const;

const soon = [
  { label: "Central de Dados", icon: Database },
  { label: "Configurações", icon: Settings },
];

export function AppShell() {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const me = useIsAdmin();

  async function signOut() {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  return (
    <div className="flex min-h-screen">
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-sidebar-border bg-sidebar transition-transform md:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <div className="flex items-center gap-2 px-5 py-5">
          <Radar className="h-5 w-5 text-primary" />
          <div>
            <div className="text-sm font-bold tracking-wide">CRYPTO RADAR</div>
            <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-accent">intelligence</div>
          </div>
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
          {live.map((i) => (
            <Link
              key={i.to}
              to={i.to}
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-md px-3 py-2 text-sm text-sidebar-foreground hover:bg-sidebar-accent"
              activeProps={{ className: "bg-sidebar-accent text-primary" }}
            >
              <i.icon className="h-4 w-4" /> {i.label}
            </Link>
          ))}
          <div className="px-3 pb-1 pt-5 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Próximas etapas</div>
          {soon.map((i) => (
            <div key={i.label} className="flex cursor-not-allowed items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground/60">
              <i.icon className="h-4 w-4" /> {i.label}
            </div>
          ))}
        </nav>
        <div className="border-t border-sidebar-border p-4 text-xs">
          <div className="truncate text-muted-foreground">{me.data?.email}</div>
          <div className="font-mono uppercase text-accent">{me.data?.role}</div>
          <button onClick={signOut} className="mt-2 flex items-center gap-2 text-muted-foreground hover:text-foreground">
            <LogOut className="h-3.5 w-3.5" /> Sair
          </button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-background/70 md:hidden" onClick={() => setOpen(false)} />}
      <div className="flex-1 md:pl-64">
        <header className="sticky top-0 z-20 flex items-center gap-3 border-b bg-background/90 px-4 py-3 backdrop-blur md:hidden">
          <button onClick={() => setOpen(true)} aria-label="Abrir menu">
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold">CRYPTO RADAR</span>
        </header>
        <main className="mx-auto max-w-7xl p-4 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle, children }: { title: string; subtitle?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {children}
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <div className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-2 text-2xl font-semibold">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}