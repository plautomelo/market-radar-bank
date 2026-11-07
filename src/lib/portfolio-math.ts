// Regra única: compras em BRL guardam o preço em reais; a conversão para USD
// acontece só na leitura (normalizeBuyPriceUsd).

// Compras B3 são salvas em reais (sem conversão); `_rate` não é usado de propósito.
export function b3StoredBuyPrice(priceBrl: number, _rate?: number): number {
  return priceBrl;
}

export function normalizeBuyPriceUsd(
  p: { buyPriceUsd: number; buyCurrency?: "USD" | "BRL" },
  rate: number,
): number {
  if (p.buyCurrency === "BRL" && p.buyPriceUsd > 0) {
    if (!Number.isFinite(rate) || rate <= 0) return 0;
    return p.buyPriceUsd / rate;
  }
  return p.buyPriceUsd;
}
