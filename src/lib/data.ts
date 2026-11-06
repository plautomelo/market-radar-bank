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

const DEFAULT_USD_TO_BRL_RATE = 5.50;

export function getUsdToBrlRate(): number {
  if (typeof window === "undefined") return DEFAULT_USD_TO_BRL_RATE;
  try {
    const cached = localStorage.getItem("crypto_radar_usd_brl_rate_v1");
    if (cached) {
      const num = parseFloat(cached);
      if (!isNaN(num) && num > 3 && num < 10) return num;
    }
  } catch {}
  return DEFAULT_USD_TO_BRL_RATE;
}

// Sincroniza a cotação oficial do dólar comercial em tempo real
if (typeof window !== "undefined") {
  fetch("https://economia.awesomeapi.com.br/last/USD-BRL")
    .then((r) => r.json())
    .then((data) => {
      const bid = parseFloat(data?.USDBRL?.bid);
      if (!isNaN(bid) && bid > 3 && bid < 10) {
        localStorage.setItem("crypto_radar_usd_brl_rate_v1", String(bid));
      }
    })
    .catch(() => {});
}

export const USD_TO_BRL_RATE = 5.50;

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
  const rate = getUsdToBrlRate();
  const val = currency === "BRL" ? vInUsd * rate : vInUsd;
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