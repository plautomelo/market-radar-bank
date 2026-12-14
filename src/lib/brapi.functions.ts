import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export interface BrapiStockItem {
  stock: string;
  name: string;
  close: number;
  change: number;
  volume: number;
  market_cap?: number | null;
  logo?: string;
  sector?: string | null;
  type: "stock" | "fund" | "bdr";
}

export interface BrapiQuoteDetail {
  symbol: string;
  shortName: string;
  longName: string;
  regularMarketPrice: number;
  regularMarketChangePercent: number;
  regularMarketDayHigh?: number;
  regularMarketDayLow?: number;
  marketCap?: number | null;
  priceEarnings?: number | null;
  earningsPerShare?: number | null;
  logourl?: string;
  updatedAt: string;
}

const DEFAULT_TOKEN = "dJnWLqksVi8i6SNB6rZUYi";

function getBrapiToken(): string {
  return process.env["BRAPI_API_KEY"] || process.env["BRAPI_TOKEN"] || DEFAULT_TOKEN;
}

// Cache local em memória no servidor para otimizar chamadas
const searchCache = new Map<string, { data: BrapiStockItem[]; timestamp: number }>();
const SEARCH_CACHE_TTL = 5 * 60 * 1000; // 5 minutos

const detailCache = new Map<string, { data: BrapiQuoteDetail; timestamp: number }>();
const DETAIL_CACHE_TTL = 60 * 1000; // 1 minuto

/**
 * Busca ativos na B3 em tempo real através da BRAPI
 */
export const searchBrapiAssets = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((query: string) => (typeof query === "string" ? query.trim() : ""))
  .handler(async ({ data: query }): Promise<BrapiStockItem[]> => {
    if (!query || query.length < 1) return [];

    const cacheKey = query.toUpperCase();
    const cached = searchCache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < SEARCH_CACHE_TTL) {
      return cached.data;
    }

    const token = getBrapiToken();
    try {
      const url = `https://brapi.dev/api/quote/list?search=${encodeURIComponent(query)}&limit=15&token=${encodeURIComponent(token)}`;
      const res = await fetch(url, { headers: { accept: "application/json" } });
      if (!res.ok) return [];

      const json = await res.json();
      const rawStocks = Array.isArray(json?.stocks) ? json.stocks : [];

      const filtered: BrapiStockItem[] = rawStocks
        .filter((s: any) => s && s.stock && !s.stock.endsWith("F")) // Remove fracionário para não poluir
        .map((s: any) => ({
          stock: String(s.stock).toUpperCase(),
          name: String(s.name || s.stock),
          close: Number(s.close) || 0,
          change: Number(s.change) || 0,
          volume: Number(s.volume) || 0,
          market_cap: s.market_cap ? Number(s.market_cap) : null,
          logo: s.logo || undefined,
          sector: s.sector || s.subsector || null,
          type: (s.type === "fund" ? "fund" : s.type === "bdr" ? "bdr" : "stock") as any,
        }));

      searchCache.set(cacheKey, { data: filtered, timestamp: Date.now() });
      return filtered;
    } catch {
      return [];
    }
  });

/**
 * Obtém detalhes fundamentalistas e cotação em tempo real de um ativo específico da B3
 */
export const fetchBrapiQuote = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((ticker: string) => (typeof ticker === "string" ? ticker.trim().toUpperCase() : ""))
  .handler(async ({ data: ticker }): Promise<BrapiQuoteDetail | null> => {
    if (!ticker) return null;

    const cached = detailCache.get(ticker);
    if (cached && Date.now() - cached.timestamp < DETAIL_CACHE_TTL) {
      return cached.data;
    }

    const token = getBrapiToken();
    try {
      const url = `https://brapi.dev/api/quote/${encodeURIComponent(ticker)}?token=${encodeURIComponent(token)}`;
      const res = await fetch(url, { headers: { accept: "application/json" } });
      if (!res.ok) return null;

      const json = await res.json();
      const a = json?.results?.[0];
      if (!a) return null;

      const detail: BrapiQuoteDetail = {
        symbol: String(a.symbol || ticker).toUpperCase(),
        shortName: String(a.shortName || a.symbol || ticker),
        longName: String(a.longName || a.shortName || ticker),
        regularMarketPrice: Number(a.regularMarketPrice) || 0,
        regularMarketChangePercent: Number(a.regularMarketChangePercent) || 0,
        ...(a.regularMarketDayHigh != null ? { regularMarketDayHigh: Number(a.regularMarketDayHigh) } : {}),
        ...(a.regularMarketDayLow != null ? { regularMarketDayLow: Number(a.regularMarketDayLow) } : {}),
        marketCap: a.marketCap != null ? Number(a.marketCap) : null,
        priceEarnings: a.priceEarnings != null ? Number(a.priceEarnings) : null,
        earningsPerShare: a.earningsPerShare != null ? Number(a.earningsPerShare) : null,
        ...(a.logourl ? { logourl: String(a.logourl) } : {}),
        updatedAt: a.regularMarketTime || new Date().toISOString(),
      };

      detailCache.set(ticker, { data: detail, timestamp: Date.now() });
      return detail;
    } catch {
      return null;
    }
  });

/**
 * Testa a integridade e saldo de conexão com a API da BRAPI
 */
export const testBrapiConnection = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async () => {
    const token = getBrapiToken();
    try {
      const res = await fetch(`https://brapi.dev/api/quote/PETR4?token=${encodeURIComponent(token)}`, {
        headers: { accept: "application/json" },
      });
      if (res.ok) {
        const json = await res.json();
        const p = json?.results?.[0];
        return {
          ok: true,
          ticker: p?.symbol || "PETR4",
          price: p?.regularMarketPrice || null,
          hasKey: Boolean(token),
        };
      }
      const errJson = await res.json().catch(() => null);
      return {
        ok: false,
        hasKey: Boolean(token),
        error: errJson?.message || `HTTP ${res.status}`,
      };
    } catch (e) {
      return {
        ok: false,
        hasKey: Boolean(token),
        error: (e as Error).message,
      };
    }
  });
