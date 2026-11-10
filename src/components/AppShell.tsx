import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import {
  LayoutDashboard, Radar, Sprout, Database, Layers, GitBranch, Plug, ShieldCheck, FlaskConical, FileText, Settings, LogOut, Menu, Landmark,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin, useUserCurrency, setUserCurrency, syncPortfolioWithCloud } from "@/lib/data";
import { cn } from "@/lib/utils";
import logo from "@/assets/logo_longevitys.jpg.asset.json";

const publicNav = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/ativos", label: "Radar & Recomendações", icon: Radar },
  { to: "/b3", label: "Mercado B3 & Dividendos", icon: Landmark },
  { to: "/relatorios", label: "Minha Carteira", icon: FileText },
  { to: "/configuracoes", label: "Configurações", icon: Settings },
] as const;

const adminNav = [
  { to: "/fontes", label: "Conexões & Fontes", icon: Plug },
  { to: "/qualidade", label: "Qualidade dos Dados", icon: ShieldCheck },
] as const;

const soon: readonly { label: string; icon: any }[] = [];

export function AppShell() {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const me = useIsAdmin();
  const currency = useUserCurrency();

  useEffect(() => {
    syncPortfolioWithCloud();
  }, []);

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
        <div className="px-3 py-3">
          <img src={logo.url} alt="Longevitys" className="mx-auto h-28 w-full object-cover object-center" />
        </div>
        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
          {publicNav.map((i) => (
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

          {me.data?.role === "admin" && (
            <>
              <div className="px-3 pb-1 pt-5 font-mono text-[10px] uppercase tracking-widest text-muted-foreground/70">
                Administração
              </div>
              {adminNav.map((i) => (
                <Link
                  key={i.to}
                  to={i.to}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 rounded-md px-3 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-sidebar-accent"
                  activeProps={{ className: "bg-sidebar-accent text-primary font-semibold" }}
                >
                  <i.icon className="h-3.5 w-3.5" /> {i.label}
                </Link>
              ))}
            </>
          )}

          {soon.length > 0 && (
            <>
              <div className="px-3 pb-1 pt-5 font-mono text-[10px] uppercase tracking-widest text-muted-foreground">Próximas etapas</div>
              {soon.map((i) => (
                <div key={i.label} className="flex cursor-not-allowed items-center gap-3 rounded-md px-3 py-2 text-sm text-muted-foreground/60">
                  <i.icon className="h-4 w-4" /> {i.label}
                </div>
              ))}
            </>
          )}
        </nav>
        <div className="border-t border-sidebar-border p-4 text-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground font-mono text-[10px] uppercase">Moeda</span>
            <button
              onClick={() => setUserCurrency(currency === "USD" ? "BRL" : "USD")}
              className="rounded border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-mono font-bold text-primary hover:bg-primary/20 transition-colors"
              title="Clique para alternar entre Dólar e Real"
            >
              {currency === "USD" ? "$ USD" : "R$ BRL"}
            </button>
          </div>
          <div className="truncate text-muted-foreground">{me.data?.email}</div>
          <div className="font-mono uppercase text-accent">{me.data?.role}</div>
          <button onClick={signOut} className="mt-2 flex items-center gap-2 text-muted-foreground hover:text-foreground">
            <LogOut className="h-3.5 w-3.5" /> Sair
          </button>
        </div>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-background/70 md:hidden" onClick={() => setOpen(false)} />}
      <div className="flex-1 md:pl-64">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b bg-background/90 px-4 py-3 backdrop-blur md:hidden">
          <div className="flex items-center gap-3">
            <button onClick={() => setOpen(true)} aria-label="Abrir menu">
              <Menu className="h-5 w-5" />
            </button>
            <span className="text-sm font-bold">Longevitys</span>
          </div>
          <button
            onClick={() => setUserCurrency(currency === "USD" ? "BRL" : "USD")}
            className="rounded border border-primary/30 bg-primary/10 px-2 py-0.5 text-xs font-mono font-bold text-primary"
            title="Alternar Dólar / Real"
          >
            {currency === "USD" ? "$ USD" : "R$ BRL"}
          </button>
        </header>
        <main className="mx-auto max-w-7xl p-4 md:p-8">
          <div className="mb-4 hidden md:flex justify-end">
            <button
              onClick={() => setUserCurrency(currency === "USD" ? "BRL" : "USD")}
              className="flex items-center gap-1.5 rounded-md border border-border px-3 py-1 text-xs font-mono font-semibold transition-colors hover:bg-accent"
              title="Clique para alternar moeda em todo o sistema"
            >
              <span className="text-muted-foreground">Exibição:</span>
              <span className={currency === "BRL" ? "text-emerald-400 font-bold" : "text-primary font-bold"}>
                {currency === "USD" ? "$ USD (Dólar)" : "R$ BRL (Real)"}
              </span>
            </button>
          </div>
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