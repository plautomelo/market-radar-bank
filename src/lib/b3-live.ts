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

import { useQuery } from "@tanstack/react-query";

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

  const endpoint = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${symbols.join(",")}`;
  const resp = await fetch(endpoint);
  if (!resp.ok) {
    throw new Error(`Yahoo Finance retornou erro: ${resp.status}`);
  }

  const json = await resp.json();
  const results = json?.quoteResponse?.result ?? [];

  const map = new Map<string, B3Quote>();
  for (const r of results) {
    const symbolRaw = r?.symbol as string | undefined;
    if (!symbolRaw) continue;

    const cleanSymbol = symbolRaw.replace(/\.SA$/i, "").toUpperCase();
    const price = Number(r.regularMarketPrice);
    if (isNaN(price)) continue;

    map.set(cleanSymbol, {
      symbol: cleanSymbol,
      price_usd: price,
      market_cap: r.marketCap ? Number(r.marketCap) : undefined,
      volume_24h: r.regularMarketVolume ? Number(r.regularMarketVolume) : undefined,
      price_change_24h: r.regularMarketChangePercent ? Number(r.regularMarketChangePercent) : undefined,
      observed_at: new Date(
        r.regularMarketTime ? Number(r.regularMarketTime) * 1000 : Date.now()
      ).toISOString(),
    });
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
    keepPreviousData: true,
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
    keepPreviousData: true,
  });
  return {
    data: query.data,
    isFetching: query.isFetching,
    refetch: query.refetch,
  };
}

export default { fetchYahooFinanceQuotes, useLiveB3Prices, useLiveIbovQuote };
