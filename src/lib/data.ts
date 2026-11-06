import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export function useIsAdmin() {
  return useQuery({
    queryKey: ["me-role"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      const { data } = await supabase.from("user_profiles").select("role").eq("user_id", u.user!.id).maybeSingle();
      return { role: data?.role ?? "viewer", email: u.user?.email ?? "" };
    },
  });
}

export const USD_TO_BRL_RATE = 5.75;

export function getUserCurrency(): "USD" | "BRL" {
  if (typeof window === "undefined") return "BRL";
  try {
    const raw = localStorage.getItem("crypto_radar_user_settings_v1");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.currency === "USD" || parsed.currency === "BRL") {
        return parsed.currency;
      }
    }
  } catch {}
  return "BRL";
}

export const fmtCurrency = (vInUsd: number | null | undefined, compact = false, forceCurrency?: "USD" | "BRL") => {
  if (vInUsd == null) return "—";
  const currency = forceCurrency || getUserCurrency();
  const val = currency === "BRL" ? vInUsd * USD_TO_BRL_RATE : vInUsd;
  return new Intl.NumberFormat(currency === "BRL" ? "pt-BR" : "en-US", {
    style: "currency",
    currency: currency,
    notation: compact ? "compact" : "standard",
    maximumFractionDigits: val < 1 ? 6 : 2,
  }).format(val);
};

export const fmtUsd = (v: number | null | undefined, compact = false) => fmtCurrency(v, compact);

export const fmtPct = (v: number | null | undefined) => (v == null ? "—" : `${v > 0 ? "+" : ""}${v.toFixed(2)}%`);

export const fmtDate = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—";

export const MATURITY_LABEL: Record<string, string> = {
  consolidated: "Consolidado",
  recent: "Recente",
  unknown: "Não classificado",
};

export function useUserCurrency(): "USD" | "BRL" {
  return getUserCurrency();
}