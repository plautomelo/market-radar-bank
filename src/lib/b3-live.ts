// src/lib/b3-live.ts
// ----------------------------------------------------------------
// Integração com Yahoo Finance para a B3 (mercado de ações brasileiro)
// ----------------------------------------------------------------
// Fornece dois hooks React‑Query para busca de cotações em tempo real:
//   1. useLiveB3Prices(symbols) – cotações de ativos B3
//   2. useLiveIbovQuote()       – índice IBOVESPA
//
// O endpoint público do Yahoo Finance não exige chave de API,
// mas é limitado a ~2 req/s. Enviamos uma única requisição com todos
// os símbolos de uma vez para respeitar esse limite.
// ----------------------------------------------------------------

import { keepPreviousData, useQuery } from "@tanstack/react-query";

const BRAPI_TOKEN = "dJnWLqksVi8i6SNB6rZUYi";

/**
 * Busca cotações na BRAPI em lotes (fallback automático quando Yahoo Finance retorna 429/erro).
 */
async function fetchBrapiQuotes(cleanSymbols: string[]): Promise<Map<string, B3Quote>> {
  const map = new Map<string, B3Quote>();
  if (cleanSymbols.length === 0) return map;

  // Divide em lotes de 20 tickers para evitar URLs muito longas
  for (let i = 0; i < cleanSymbols.length; i += 20) {
    const batch = cleanSymbols.slice(i, i + 20);
    try {
      const url = `https://brapi.dev/api/quote/${batch.join(",")}?token=${BRAPI_TOKEN}`;
      const resp = await fetch(url);
      if (!resp.ok) continue;

      const json = await resp.json();
      const results: any[] = json?.results ?? [];
      for (const r of results) {
        const cleanSymbol = String(r?.symbol || "").toUpperCase();
        const price = Number(r?.regularMarketPrice);
        if (!cleanSymbol || isNaN(price) || price <= 0) continue;

        map.set(cleanSymbol, {
          symbol: cleanSymbol,
          price_usd: price,
          ...(r.marketCap ? { market_cap: Number(r.marketCap) } : {}),
          ...(r.regularMarketVolume ? { volume_24h: Number(r.regularMarketVolume) } : {}),
          ...(r.regularMarketChangePercent != null ? { price_change_24h: Number(r.regularMarketChangePercent) } : {}),
          observed_at: r.regularMarketTime || new Date().toISOString(),
        });
      }
    } catch {
      // continua para o próximo lote
    }
  }
  return map;
}

/** Formato normalizado de cotação usado em todo o portal */
export interface B3Quote {
  symbol: string;
  /** Preço em BRL (retornado pelo Yahoo Finance para ativos B3) */
  price_usd: number;
  market_cap?: number;
  volume_24h?: number;
  price_change_24h?: number;
  observed_at: string;
}

/**
 * Busca cotações de uma lista de símbolos B3 no Yahoo Finance.
 * Os símbolos devem estar no formato "PETR4.SA".
 * Retorna um Map com chave = símbolo limpo (sem ".SA"), em maiúsculas.
 */
export async function fetchYahooFinanceQuotes(
  symbols: string[]
): Promise<Map<string, B3Quote>> {
  if (symbols.length === 0) return new Map();

  const map = new Map<string, B3Quote>();
  try {
    const endpoint = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${symbols.join(",")}`;
    const resp = await fetch(endpoint);
    if (resp.ok) {
      const json = await resp.json();
      const results = json?.quoteResponse?.result ?? [];

      for (const r of results) {
        const symbolRaw = r?.symbol as string | undefined;
        if (!symbolRaw) continue;

        const cleanSymbol = symbolRaw.replace(/\.SA$/i, "").toUpperCase();
        const price = Number(r.regularMarketPrice);
        if (isNaN(price)) continue;

        map.set(cleanSymbol, {
          symbol: cleanSymbol,
          price_usd: price,
          ...(r.marketCap ? { market_cap: Number(r.marketCap) } : {}),
          ...(r.regularMarketVolume ? { volume_24h: Number(r.regularMarketVolume) } : {}),
          ...(r.regularMarketChangePercent ? { price_change_24h: Number(r.regularMarketChangePercent) } : {}),
          observed_at: new Date(
            r.regularMarketTime ? Number(r.regularMarketTime) * 1000 : Date.now()
          ).toISOString(),
        });
      }
    }
  } catch {
    // Fallback para BRAPI abaixo
  }

  if (map.size === 0) {
    const cleanSymbols = symbols.map((s) => s.replace(/\.SA$/i, "").toUpperCase());
    return fetchBrapiQuotes(cleanSymbols);
  }

  return map;
}

/**
 * Hook React‑Query que retorna cotações ao vivo dos ativos B3.
 * Atualiza automaticamente a cada 60 segundos.
 */
export function useLiveB3Prices(symbols: string[]) {
  const query = useQuery({
    queryKey: ["b3_prices", [...symbols].sort()],
    queryFn: () => fetchYahooFinanceQuotes(symbols),
    refetchInterval: 60_000,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    enabled: symbols.length > 0,
  });
  return {
    data: query.data ?? new Map<string, B3Quote>(),
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}

/**
 * Hook React‑Query que retorna a cotação ao vivo do índice IBOVESPA (^BVSP).
 * Atualiza automaticamente a cada 60 segundos.
 */
export function useLiveIbovQuote() {
  const query = useQuery({
    queryKey: ["b3_ibov"],
    queryFn: async () => {
      const symbol = encodeURIComponent("^BVSP");
      const resp = await fetch(
        `https://query1.finance.yahoo.com/v8/finance/chart/${symbol}`
      );
      if (!resp.ok) throw new Error("Falha ao buscar cotação do IBOV");
      const json = await resp.json();
      const meta = json?.chart?.result?.[0]?.meta;
      if (!meta || typeof meta.regularMarketPrice !== "number") return null;

      const marketTimeSec =
        typeof meta.regularMarketTime === "number" ? meta.regularMarketTime : null;
      const updatedAt = marketTimeSec
        ? new Date(marketTimeSec * 1000).toISOString()
        : new Date().toISOString();
      const change = Number((meta.regularMarketChangePercent ?? 0).toFixed(2));
      const price = Number(meta.regularMarketPrice.toFixed(2));
      const now = Date.now();
      const marketState =
        marketTimeSec && now - marketTimeSec * 1000 < 5 * 60 * 1000
          ? "OPEN"
          : "CLOSED";

      return { price, change24h: change, updatedAt, marketState } as const;
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });
  return {
    data: query.data,
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}

// ----------------------------------------------------------------
// HOOK DE FUNDAMENTOS AO VIVO — Yahoo Finance v8 chart endpoint
// Retorna: P/L, LPA (EPS), VPA estimado, DY 12M, e data de atualização
// para recalcular Graham, Bazin e os scores sem depender dos dados estáticos.
// ----------------------------------------------------------------

export interface B3FundamentalsLive {
  symbol: string;
  /** P/L (trailingPE) */
  pl: number | null;
  /** LPA — Lucro por Ação (trailingEps) */
  lpa: number | null;
  /** VPA — Valor Patrimonial por Ação (bookValue) */
  vpa: number | null;
  /** DY 12 meses em % (trailingAnnualDividendYield * 100) */
  dividend_yield: number | null;
  /** Dividendo total 12M em R$ por ação */
  dividend_12m: number | null;
  /** ROE estimado (trailingEps / bookValue * 100) */
  roe: number | null;
  /** Data base dos fundamentos (ISO string) */
  fundamentals_as_of: string;
}

/**
 * Busca fundamentos em tempo real para uma lista de símbolos B3 via Yahoo Finance.
 * Usa o endpoint v8/finance/chart que devolve price + fundamentals em um só request.
 * Os símbolos devem estar no formato "PETR4.SA".
 */
export async function fetchYahooFundamentals(
  symbols: string[]
): Promise<Map<string, B3FundamentalsLive>> {
  const result = new Map<string, B3FundamentalsLive>();
  if (symbols.length === 0) return result;

  // Yahoo Finance aceita múltiplos símbolos no endpoint v7/finance/quote
  // que inclui os campos fundamentalistas na mesma chamada das cotações
  const endpoint = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${symbols.join(",")}&fields=trailingPE,trailingEps,bookValue,trailingAnnualDividendYield,trailingAnnualDividendRate,regularMarketPrice`;

  try {
    const resp = await fetch(endpoint);
    if (!resp.ok) return result;

    const json = await resp.json();
    const results: any[] = json?.quoteResponse?.result ?? [];

    for (const r of results) {
      const symbolRaw = r?.symbol as string | undefined;
      if (!symbolRaw) continue;

      const cleanSymbol = symbolRaw.replace(/\.SA$/i, "").toUpperCase();
      const price: number = Number(r.regularMarketPrice) || 0;

      const lpa = r.trailingEps != null ? Number(r.trailingEps) : null;
      const vpa = r.bookValue != null ? Number(r.bookValue) : null;
      const pl = r.trailingPE != null ? Number(r.trailingPE) : (lpa && lpa > 0 && price > 0 ? Number((price / lpa).toFixed(1)) : null);
      const dyRaw = r.trailingAnnualDividendYield != null ? Number(r.trailingAnnualDividendYield) : null;
      const div12mRaw = r.trailingAnnualDividendRate != null ? Number(r.trailingAnnualDividendRate) : null;

      // DY em % (Yahoo entrega como decimal, ex: 0.075 → 7.5%)
      const dividend_yield = dyRaw != null ? Number((dyRaw * 100).toFixed(2)) : null;
      const dividend_12m = div12mRaw != null ? Number(div12mRaw.toFixed(4)) : null;

      // ROE estimado: LPA / VPA * 100
      const roe = lpa != null && vpa != null && vpa > 0
        ? Number(((lpa / vpa) * 100).toFixed(1))
        : null;

      result.set(cleanSymbol, {
        symbol: cleanSymbol,
        pl,
        lpa,
        vpa,
        dividend_yield,
        dividend_12m,
        roe,
        fundamentals_as_of: new Date().toISOString().slice(0, 10),
      });
    }
  } catch {
    // falha silenciosa — tenta fallback BRAPI abaixo
  }

  // Fallback automático para BRAPI quando Yahoo Finance falhar ou retornar 429
  if (result.size === 0) {
    const cleanSymbols = symbols.map((s) => s.replace(/\.SA$/i, "").toUpperCase());
    for (let i = 0; i < cleanSymbols.length; i += 20) {
      const batch = cleanSymbols.slice(i, i + 20);
      try {
        const resp = await fetch(`https://brapi.dev/api/quote/${batch.join(",")}?token=${BRAPI_TOKEN}`);
        if (!resp.ok) continue;
        const json = await resp.json();
        const items: any[] = json?.results ?? [];
        for (const r of items) {
          const cleanSymbol = String(r?.symbol || "").toUpperCase();
          if (!cleanSymbol) continue;
          const price = Number(r?.regularMarketPrice) || 0;
          const lpa = r?.earningsPerShare != null ? Number(r.earningsPerShare) : null;
          const pl = r?.priceEarnings != null
            ? Number(r.priceEarnings)
            : (lpa && lpa > 0 && price > 0 ? Number((price / lpa).toFixed(1)) : null);

          result.set(cleanSymbol, {
            symbol: cleanSymbol,
            pl,
            lpa,
            vpa: null,
            dividend_yield: null,
            dividend_12m: null,
            roe: null,
            fundamentals_as_of: new Date().toISOString().slice(0, 10),
          });
        }
      } catch {
        // continua para o próximo lote
      }
    }
  }

  return result;
}

/**
 * Hook React-Query que busca fundamentos ao vivo para os ativos B3.
 * Atualiza a cada 6 horas (fundamentos mudam pouco ao longo do dia).
 */
export function useLiveB3Fundamentals(symbols: string[]) {
  const query = useQuery({
    queryKey: ["b3_fundamentals", [...symbols].sort()],
    queryFn: () => fetchYahooFundamentals(symbols),
    refetchInterval: 6 * 60 * 60 * 1000, // 6 horas
    staleTime: 3 * 60 * 60 * 1000,       // 3 horas
    placeholderData: keepPreviousData,
    enabled: symbols.length > 0,
  });
  return {
    data: query.data ?? new Map<string, B3FundamentalsLive>(),
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}

export default { fetchYahooFinanceQuotes, useLiveB3Prices, useLiveIbovQuote, fetchYahooFundamentals, useLiveB3Fundamentals };
