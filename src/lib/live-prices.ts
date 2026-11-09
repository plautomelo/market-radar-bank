/**
 * live-prices.ts
 * 
 * Hook centralizado que busca preços ao vivo da CoinGecko DIRETO do browser.
 * Sem passar pelo Supabase, sem botão manual de sync.
 * Atualiza automaticamente a cada 60 segundos enquanto a tela está aberta.
 * 
 * Os dados retornados são compatíveis com o formato market_observations do Supabase,
 * então substituem transparentemente os dados antigos do banco.
 */

import { useQuery } from "@tanstack/react-query";

export interface LiveCryptoPrice {
  id: string;          // coingecko id (ex: "bitcoin")
  symbol: string;      // ex: "btc"
  name: string;
  price_usd: number;
  market_cap: number | null;
  volume_24h: number | null;
  price_change_24h: number | null; // percentual
  observed_at: string; // ISO timestamp da busca
}

// Mapa de símbolo → coingecko id para os principais ativos
const SYMBOL_TO_CG_ID: Record<string, string> = {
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
  OP: "optimism",
  ARB: "arbitrum",
  ATOM: "cosmos",
  LTC: "litecoin",
  BCH: "bitcoin-cash",
  ICP: "internet-computer",
  INJ: "injective-protocol",
  SEI: "sei-network",
  TIA: "celestia",
  PYTH: "pyth-network",
  JTO: "jito-governance-token",
  WIF: "dogwifcoin",
  JUP: "jupiter-exchange-solana",
  BONK: "bonk",
};

// Cache local para evitar requisições desnecessárias entre re-renders
let _priceCache: Map<string, LiveCryptoPrice> | null = null;
let _cacheTimestamp = 0;
const CACHE_TTL_MS = 55_000; // 55 segundos

async function fetchLivePricesFromCoinGecko(): Promise<Map<string, LiveCryptoPrice>> {
  // Retorna cache se ainda válido
  if (_priceCache && Date.now() - _cacheTimestamp < CACHE_TTL_MS) {
    return _priceCache;
  }

  const ids = Object.values(SYMBOL_TO_CG_ID).join(",");
  const url = `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${ids}&order=market_cap_desc&per_page=100&page=1&sparkline=false&price_change_percentage=24h`;

  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) throw new Error(`CoinGecko retornou HTTP ${res.status}`);

  const data: any[] = await res.json();
  const now = new Date().toISOString();

  const map = new Map<string, LiveCryptoPrice>();

  for (const coin of data) {
    const price: LiveCryptoPrice = {
      id: coin.id,
      symbol: (coin.symbol || "").toUpperCase(),
      name: coin.name,
      price_usd: Number(coin.current_price) || 0,
      market_cap: coin.market_cap ? Number(coin.market_cap) : null,
      volume_24h: coin.total_volume ? Number(coin.total_volume) : null,
      price_change_24h: coin.price_change_percentage_24h != null
        ? Number(coin.price_change_percentage_24h)
        : null,
      observed_at: now,
    };
    // Indexa por CoinGecko ID e por símbolo
    map.set(coin.id, price);
    map.set(price.symbol, price);
  }

  _priceCache = map;
  _cacheTimestamp = Date.now();
  return map;
}

/**
 * Hook React que retorna preços ao vivo da CoinGecko.
 * Atualiza a cada 60 segundos automaticamente.
 * 
 * @returns Map indexada por símbolo (ex: "BTC") e por CoinGecko ID (ex: "bitcoin")
 */
export function useLiveCryptoPrices() {
  return useQuery({
    queryKey: ["live_crypto_prices_cg"],
    queryFn: fetchLivePricesFromCoinGecko,
    refetchInterval: 60_000,          // atualiza a cada 60s automaticamente
    staleTime: 55_000,                // considera dados frescos por 55s
    retry: 2,
    retryDelay: 3_000,
  });
}

/**
 * Converte o Map de preços ao vivo para o formato compatível com market_observations do Supabase.
 * Permite substituir transparentemente os dados antigos do banco pelos dados ao vivo.
 */
export function livePricesToObservations(
  liveMap: Map<string, LiveCryptoPrice>,
  assets: Array<{ id: string; symbol: string }>
): Map<string, { price_usd: number; market_cap: number | null; volume_24h: number | null; price_change_24h: number | null; observed_at: string }> {
  const obs = new Map<string, any>();

  for (const asset of assets) {
    const sym = asset.symbol.toUpperCase();
    const live = liveMap.get(sym) || liveMap.get(SYMBOL_TO_CG_ID[sym] || "");
    if (live) {
      obs.set(asset.id, {
        asset_id: asset.id,
        price_usd: live.price_usd,
        market_cap: live.market_cap,
        volume_24h: live.volume_24h,
        price_change_24h: live.price_change_24h,
        observed_at: live.observed_at,
      });
    }
  }

  return obs;
}
