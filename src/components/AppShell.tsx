import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
  LayoutDashboard,
  Radar,
  Database,
  Layers,
  GitBranch,
  Plug,
  ShieldCheck,
  FlaskConical,
  FileText,
  Settings,
  LogOut,
  Menu,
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
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Mobile backdrop */}
      {open && (
        <div
          className="fixed inset-0 z-40 bg-background/80 backdrop-blur-sm lg:hidden"
          onClick={() => setOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r bg-card transition-transform lg:static lg:translate-x-0",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="flex h-16 items-center gap-2 border-b px-6">
          <Radar className="h-6 w-6 text-primary" />
          <span className="font-mono text-sm font-semibold tracking-wider uppercase">
            Crypto Radar
          </span>
        </div>

        <nav className="flex-1 space-y-1 p-4">
          {live.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              onClick={() => setOpen(false)}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-muted text-muted-foreground hover:text-foreground [&.active]:bg-muted [&.active]:text-foreground"
            >
              <item.icon className="h-4 w-4" />
              {item.label}
            </Link>
          ))}

          <div className="pt-4">
            <p className="px-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground/60">
              Próximas Etapas
            </p>
            <div className="mt-2 space-y-1">
              {soon.map((item) => (
                <div
                  key={item.label}
                  className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground/40 cursor-not-allowed"
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </div>
              ))}
            </div>
          </div>
        </nav>

        <div className="border-t p-4">
          <div className="flex items-center justify-between">
            <div className="truncate">
              <p className="truncate text-xs font-medium">{me.data?.email}</p>
              <span className="inline-block rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-primary">
                {me.data?.role ?? "viewer"}
              </span>
            </div>
            <button
              onClick={signOut}
              title="Sair"
              className="rounded p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main content */}
      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex h-16 items-center border-b px-4 lg:hidden">
          <button
            onClick={() => setOpen(true)}
            className="rounded p-2 text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Menu className="h-5 w-5" />
          </button>
        </header>

        <main className="flex-1 overflow-y-auto p-4 md:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function PageHeader({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
      {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
    </div>
  );
}