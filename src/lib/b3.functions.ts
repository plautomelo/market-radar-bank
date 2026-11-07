import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { validateB3Tickers } from "./b3-tickers";

export interface B3LiveMarketQuote {
  ticker: string;
  price: number;
  change24h: number;
  high52?: number;
  low52?: number;
  updatedAt: string;
}

// Servidor de Extração e Validação em Tempo Real de Cotações da Bolsa B3
export const fetchB3LiveQuotes = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((tickers: string[]) => validateB3Tickers(tickers))
  .handler(async ({ data: tickers }): Promise<Record<string, B3LiveMarketQuote>> => {
    const results: Record<string, B3LiveMarketQuote> = {};
    const now = new Date().toISOString();

    const fetchSingle = async (cleanTicker: string) => {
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
            results[cleanTicker] = {
              ticker: cleanTicker,
              price: Number(meta.regularMarketPrice.toFixed(2)),
              change24h: Number((meta.regularMarketChangePercent ?? 0).toFixed(2)),
              ...(meta.fiftyTwoWeekHigh ? { high52: Number(meta.fiftyTwoWeekHigh.toFixed(2)) } : {}),
              ...(meta.fiftyTwoWeekLow ? { low52: Number(meta.fiftyTwoWeekLow.toFixed(2)) } : {}),
              updatedAt: now,
            };
          }
        }
      } catch {
        // Silencioso para fallback gracioso
      }
    };

    for (let i = 0; i < tickers.length; i += 6) {
      const batch = tickers.slice(i, i + 6);
      await Promise.all(batch.map((t) => fetchSingle(t)));
    }

    return results;
  });
