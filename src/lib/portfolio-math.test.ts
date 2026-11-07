import { describe, expect, it } from "vitest";
import { b3StoredBuyPrice, normalizeBuyPriceUsd } from "./portfolio-math";

describe("conversão cambial de compras B3", () => {
  it("100 BBAS3 a R$ 17,13 cotada a R$ 17,13 dá 0% de lucro (não +450%)", () => {
    const rate = 5.5;
    const stored = { buyPriceUsd: b3StoredBuyPrice(17.13, rate), buyCurrency: "BRL" as const };
    const buyUsd = normalizeBuyPriceUsd(stored, rate);
    const currentUsd = 17.13 / rate;
    const pnlPct = ((currentUsd - buyUsd) / buyUsd) * 100;
    expect(pnlPct).toBeCloseTo(0, 6);
  });

  it("taxa 0 não gera Infinity", () => {
    expect(normalizeBuyPriceUsd({ buyPriceUsd: 17.13, buyCurrency: "BRL" }, 0)).toBe(0);
  });
});
