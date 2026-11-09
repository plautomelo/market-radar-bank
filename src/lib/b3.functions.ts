import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { validateB3Tickers } from "./b3-tickers";
import { determineMarketState } from "./b3-market-state";

export interface B3LiveMarketQuote {
  ticker: string;
  price: number;
  change24h: number;
  high52?: number;
  low52?: number;
  updatedAt: string;
  marketTime?: number;
  marketState?: "OPEN" | "CLOSED";
}

interface CacheEntry {
  quote: B3LiveMarketQuote;
  cachedAtMs: number;
}

const quoteCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 60 * 1000; // Cache de 60 segundos por ticker

// Servidor de Extração e Validação em Tempo Real de Cotações da Bolsa B3
export const fetchB3LiveQuotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((tickers: string[]) => validateB3Tickers(tickers))
  .handler(async ({ data: tickers }): Promise<Record<string, B3LiveMarketQuote>> => {
    const results: Record<string, B3LiveMarketQuote> = {};
    const now = new Date().toISOString();
    const nowEpoch = Math.floor(Date.now() / 1000);

    const fetchSingle = async (cleanTicker: string) => {
      // 1. Verifica cache local válido (TTL de 60s)
      const cached = quoteCache.get(cleanTicker);
      if (cached && Date.now() - cached.cachedAtMs < CACHE_TTL_MS) {
        results[cleanTicker] = cached.quote;
        return;
      }

      const symbol = encodeURIComponent(`${cleanTicker}.SA`);
      try {
        const ctrl = new AbortController();
        const timeout = setTimeout(() => ctrl.abort(), 6000);
        const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${symbol}`, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
            Accept: "application/json",
          },
          signal: ctrl.signal,
        });
        clearTimeout(timeout);

        if (res.ok) {
          const json = await res.json();
          const meta = json?.chart?.result?.[0]?.meta;
          if (meta && typeof meta.regularMarketPrice === "number" && meta.regularMarketPrice > 0) {
            // Usa o horário oficial do pregão da fonte em vez de new Date()
            const marketTimeSec = typeof meta.regularMarketTime === "number" ? meta.regularMarketTime : null;
            const quoteTime = marketTimeSec ? new Date(marketTimeSec * 1000).toISOString() : now;

            // Determina se o pregão da B3 está aberto ou fechado derivado do Yahoo
            const marketState = determineMarketState(meta, nowEpoch);

            const quote: B3LiveMarketQuote = {
              ticker: cleanTicker,
              price: Number(meta.regularMarketPrice.toFixed(2)),
              change24h: Number((meta.regularMarketChangePercent ?? 0).toFixed(2)),
              ...(meta.fiftyTwoWeekHigh ? { high52: Number(meta.fiftyTwoWeekHigh.toFixed(2)) } : {}),
              ...(meta.fiftyTwoWeekLow ? { low52: Number(meta.fiftyTwoWeekLow.toFixed(2)) } : {}),
              updatedAt: quoteTime,
              marketTime: marketTimeSec ?? undefined,
              ...(marketState ? { marketState } : {}),
            };

            results[cleanTicker] = quote;
            quoteCache.set(cleanTicker, { quote, cachedAtMs: Date.now() });
          }
        }
      } catch {
        // Fallback para cache existente se houver falha de rede transitória
        if (cached) {
          results[cleanTicker] = cached.quote;
        }
      }
    };

    for (let i = 0; i < tickers.length; i += 6) {
      const batch = tickers.slice(i, i + 6);
      await Promise.all(batch.map((t) => fetchSingle(t)));
    }

    return results;
  });

export interface B3IndexQuote {
  symbol: "^BVSP";
  name: string;
  price: number;
  change24h: number;
  updatedAt: string;
  isFallback: boolean;
  marketState?: "OPEN" | "CLOSED";
}

const ALLOWED_INDEX_SYMBOLS = new Set(["^BVSP"]);
let cachedIbovIndex: { quote: B3IndexQuote; cachedAtMs: number } | null = null;
const IBOV_CACHE_TTL_MS = 60 * 1000;

export const fetchB3IbovQuote = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async (): Promise<B3IndexQuote | null> => {
    const symbol = "^BVSP";
    if (!ALLOWED_INDEX_SYMBOLS.has(symbol)) return null;

    if (cachedIbovIndex && Date.now() - cachedIbovIndex.cachedAtMs < IBOV_CACHE_TTL_MS) {
      return cachedIbovIndex.quote;
    }

    try {
      const ctrl = new AbortController();
      const timeout = setTimeout(() => ctrl.abort(), 6000);
      const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}`, {
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
          Accept: "application/json",
        },
        signal: ctrl.signal,
      });
      clearTimeout(timeout);

      if (res.ok) {
        const json = await res.json();
        const meta = json?.chart?.result?.[0]?.meta;
        if (meta && typeof meta.regularMarketPrice === "number" && meta.regularMarketPrice > 0) {
          const marketTimeSec = typeof meta.regularMarketTime === "number" ? meta.regularMarketTime : null;
          const quoteTime = marketTimeSec ? new Date(marketTimeSec * 1000).toISOString() : new Date().toISOString();
          const nowEpoch = Math.floor(Date.now() / 1000);
          const marketState = determineMarketState(meta, nowEpoch);

          const quote: B3IndexQuote = {
            symbol: "^BVSP",
            name: "IBOVESPA",
            price: Number(meta.regularMarketPrice.toFixed(2)),
            change24h: Number((meta.regularMarketChangePercent ?? 0).toFixed(2)),
            updatedAt: quoteTime,
            isFallback: false,
            ...(marketState ? { marketState } : {}),
          };
          cachedIbovIndex = { quote, cachedAtMs: Date.now() };
          return quote;
        }
      }
    } catch {
      if (cachedIbovIndex) {
        return { ...cachedIbovIndex.quote, isFallback: true };
      }
    }
    return null;
  });
