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
export const DEFAULT_USD_FALLBACK_DATE = "06/11/2026";

export function getUsdRateInfo(): { rate: number; isFallback: boolean; date: string } {
  if (typeof window === "undefined") {
    return { rate: DEFAULT_USD_TO_BRL_RATE, isFallback: true, date: DEFAULT_USD_FALLBACK_DATE };
  }
  try {
    const cached = localStorage.getItem("crypto_radar_usd_brl_rate_v1");
    const cachedDate = localStorage.getItem("crypto_radar_usd_brl_date_v1");
    if (cached) {
      const num = parseFloat(cached);
      if (!isNaN(num) && num > 3 && num < 10) {
        return { rate: num, isFallback: false, date: cachedDate || "Hoje" };
      }
    }
  } catch {}
  return { rate: DEFAULT_USD_TO_BRL_RATE, isFallback: true, date: DEFAULT_USD_FALLBACK_DATE };
}

export function getUsdToBrlRate(): number {
  return getUsdRateInfo().rate;
}

// Sincroniza a cotação oficial do dólar comercial em tempo real
if (typeof window !== "undefined") {
  fetch("https://economia.awesomeapi.com.br/last/USD-BRL")
    .then((r) => r.json())
    .then((data) => {
      const bid = parseFloat(data?.USDBRL?.bid);
      const createDate = data?.USDBRL?.create_date
        ? new Date(data.USDBRL.create_date).toLocaleDateString("pt-BR")
        : new Date().toLocaleDateString("pt-BR");
      if (!isNaN(bid) && bid > 3 && bid < 10) {
        localStorage.setItem("crypto_radar_usd_brl_rate_v1", String(bid));
        localStorage.setItem("crypto_radar_usd_brl_date_v1", createDate);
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

export function setUserCurrency(c: "USD" | "BRL"): void {
  if (typeof window === "undefined") return;
  try {
    const raw = localStorage.getItem("crypto_radar_user_settings_v1");
    const parsed = raw ? JSON.parse(raw) : {};
    parsed.currency = c;
    localStorage.setItem("crypto_radar_user_settings_v1", JSON.stringify(parsed));
    window.location.reload();
  } catch {}
}

export interface PortfolioPosition {
  id: string;
  assetId: string;
  symbol: string;
  name: string;
  amount: number;
  buyPriceUsd: number;
  boughtAt: string;
  // Campos opcionais de suporte a múltiplos mercados
  buyCurrency?: "BRL" | "USD";
  date?: string;
  marketCategory?: "ACAO" | "FII" | "CRIPTO"; // categoria explícita definida pelo usuário
}

const STORAGE_KEY = "crypto_radar_portfolio_v1";

export function getStoredPortfolio(): PortfolioPosition[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((item: any, idx: number) => ({
      id: item.id || `pos_${idx}_${Date.now()}`,
      assetId: item.assetId || "",
      symbol: item.symbol || "",
      name: item.name || "",
      amount: Number(item.amount) || 0,
      buyPriceUsd: Number(item.buyPriceUsd) || 0,
      boughtAt: item.boughtAt ? String(item.boughtAt).slice(0, 10) : new Date().toISOString().slice(0, 10),
      buyCurrency: item.buyCurrency || undefined,
      date: item.date || undefined,
      marketCategory: item.marketCategory || undefined,
    }));
  } catch {
    return [];
  }
}

// Deduplica e sanitiza a lista de posições garantindo IDs únicos
export function deduplicatePortfolio(items: PortfolioPosition[]): PortfolioPosition[] {
  const seenIds = new Set<string>();
  const result: PortfolioPosition[] = [];

  for (const item of items) {
    if (!item) continue;
    // Se o ID for duplicado ou vazio, gera um id estável baseado no ativo
    let id = item.id;
    if (!id || seenIds.has(id)) {
      id = `${item.symbol || item.assetId || "pos"}_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    }
    seenIds.add(id);
    result.push({
      ...item,
      id,
    });
  }

  return result;
}

export function saveStoredPortfolio(items: PortfolioPosition[]) {
  if (typeof window === "undefined") return;
  const cleanItems = deduplicatePortfolio(items);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cleanItems));
  try {
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) {
        supabase.auth.updateUser({
          data: { portfolio: cleanItems }
        }).catch((e) => console.warn("Supabase portfolio sync warning:", e));
      }
    }).catch(() => {});
  } catch {}
}

export async function syncPortfolioWithCloud(): Promise<PortfolioPosition[]> {
  if (typeof window === "undefined") return [];
  const localItems = deduplicatePortfolio(getStoredPortfolio());
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return localItems;

    const cloudRaw = user.user_metadata?.["portfolio"];
    const cloudItems: PortfolioPosition[] = Array.isArray(cloudRaw) ? deduplicatePortfolio(cloudRaw) : [];

    // Caso 1: Celular novo / cache limpo -> baixa da nuvem
    if (localItems.length === 0 && cloudItems.length > 0) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cloudItems));
      return cloudItems;
    }

    // Caso 2: Compras feitas no Desktop antes da nuvem -> sobe para a nuvem
    if (localItems.length > 0 && cloudItems.length === 0) {
      await supabase.auth.updateUser({ data: { portfolio: localItems } });
      return localItems;
    }

    // Caso 3: Ambos possuem compras -> a nuvem é a fonte de verdade,
    // garantindo integridade de dados e que itens deletados não ressuscitem
    if (cloudItems.length > 0) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cloudItems));
      return cloudItems;
    }
  } catch (err) {
    console.warn("Sync portfolio with cloud failed:", err);
  }
  return localItems;
}

const KNOWN_COINGECKO_SLUGS: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  BNB: "binancecoin",
  XRP: "ripple",
  ADA: "cardano",
  DOGE: "dogecoin",
  AVAX: "avalanche-2",
  DOT: "polkadot",
  LINK: "chainlink",
  NEAR: "near",
  SUI: "sui",
  APT: "aptos",
  MATIC: "matic-network",
  POL: "polygon-ecosystem-token",
  RENDER: "render-token",
  TAO: "bittensor",
  FET: "fetch-ai",
  AAVE: "aave",
  UNI: "uniswap",
  MKR: "maker",
  LDO: "lido-dao",
  ARB: "arbitrum",
  OP: "optimism",
  TRX: "tron",
  ATOM: "cosmos",
};

export function getCoinGeckoUrl(slug?: string | null, name?: string, symbol?: string): string {
  const sym = (symbol || "").toUpperCase().trim();
  if (KNOWN_COINGECKO_SLUGS[sym]) {
    return `https://www.coingecko.com/en/coins/${KNOWN_COINGECKO_SLUGS[sym]}`;
  }
  const clean = (slug || name || symbol || "bitcoin")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `https://www.coingecko.com/en/coins/${clean}`;
}