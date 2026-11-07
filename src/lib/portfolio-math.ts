// Regra única: compras em BRL guardam o preço em reais; a conversão para USD
// acontece só na leitura (normalizeBuyPriceUsd).

// Reproduz o comportamento antigo de b3.tsx (divide ao salvar) — será corrigido.
export function b3StoredBuyPrice(priceBrl: number, rate: number): number {
  return priceBrl / rate;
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
