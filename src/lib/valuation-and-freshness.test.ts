import { describe, it, expect } from "vitest";
import { formatObservedAt } from "./date-freshness";
import { determineMarketState } from "./b3-market-state";
import { calculateGrahamPrice, calculateBazinPrice, calculateB3Score } from "./b3";
import { calculateAssetScore } from "./scoring";

describe("formatObservedAt freshness formatting", () => {
  it("formats observed_at under 24 hours as not amber", () => {
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    const res = formatObservedAt(twoHoursAgo);
    expect(res.isAmber).toBe(false);
    expect(res.text).toBe("atualizado há 2h");
    expect(res.hours).toBeCloseTo(2, 0);
  });

  it("formats observed_at over 24 hours as amber", () => {
    const twentySixHoursAgo = new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString();
    const res = formatObservedAt(twentySixHoursAgo);
    expect(res.isAmber).toBe(true);
    expect(res.text).toBe("atualizado há 26h");
    expect(res.hours).toBeCloseTo(26, 0);
  });

  it("handles null, undefined and invalid dates safely", () => {
    const nullRes = formatObservedAt(null);
    expect(nullRes.isAmber).toBe(true);
    expect(nullRes.text).toBe("Sem coleta recente");
    expect(nullRes.hours).toBeNull();

    const undefRes = formatObservedAt(undefined);
    expect(undefRes.isAmber).toBe(true);
    expect(undefRes.text).toBe("Sem coleta recente");

    const invalidRes = formatObservedAt("data-invalida");
    expect(invalidRes.isAmber).toBe(true);
    expect(invalidRes.text).toBe("Sem coleta recente");
    expect(invalidRes.hours).toBeNull();
  });
});

describe("determineMarketState (B3 Trading Hours)", () => {
  it("determines OPEN during trading period", () => {
    const state = determineMarketState(
      {
        currentTradingPeriod: {
          regular: { start: 1000, end: 2000 },
        },
      },
      1500
    );
    expect(state).toBe("OPEN");
  });

  it("determines CLOSED outside trading period", () => {
    const state = determineMarketState(
      {
        currentTradingPeriod: {
          regular: { start: 1000, end: 2000 },
        },
      },
      2500
    );
    expect(state).toBe("CLOSED");
  });

  it("determines CLOSED on weekend or holiday via Yahoo marketState", () => {
    const closedState = determineMarketState({ marketState: "CLOSED" });
    expect(closedState).toBe("CLOSED");

    const postState = determineMarketState({ marketState: "POST" });
    expect(postState).toBe("CLOSED");
  });

  it("returns undefined when no reliable data exists", () => {
    expect(determineMarketState(null)).toBeUndefined();
    expect(determineMarketState({})).toBeUndefined();
    expect(determineMarketState({ marketState: "" })).toBeUndefined();
  });
});

describe("Valuation Models & Scoring Formulas", () => {
  it("calculateGrahamPrice: reference case LPA 2.53 and VPA 31.64 returns R$ 42.44", () => {
    const price = calculateGrahamPrice(2.53, 31.64);
    expect(price).toBe(42.44);
  });

  it("calculateGrahamPrice: returns 0 when LPA <= 0, VPA <= 0 or zero", () => {
    expect(calculateGrahamPrice(0, 31.64)).toBe(0);
    expect(calculateGrahamPrice(-2.53, 31.64)).toBe(0);
    expect(calculateGrahamPrice(2.53, 0)).toBe(0);
    expect(calculateGrahamPrice(2.53, -10)).toBe(0);
  });

  it("calculateBazinPrice: returns 0 for zero or negative dividend, and calculates price ceiling for 6%", () => {
    expect(calculateBazinPrice(0)).toBe(0);
    expect(calculateBazinPrice(-1.5)).toBe(0);
    expect(calculateBazinPrice(2.4)).toBe(40.0);
  });

  it("calculateB3Score: calculates score and handles edge cases (LPA <= 0, zero div, zero price, extremes)", () => {
    const baseAsset = {
      ticker: "TEST3",
      name: "Empresa Teste",
      sector: "Bancos",
      category: "AÃ‡ÃƒO" as const,
      current_price: 30,
      dividend_yield: 8,
      dividend_12m: 2.4,
      lpa: 3.5,
      vpa: 28,
      roe: 15,
      pvp: 1.07,
      pl: 8.5,
      margem_liquida: 15,
      divida_liquida_ebitda: 0.5,
      liquidez_corrente: 1.5,
      cagr_lucros_5a: 10,
      fundamentals_as_of: "2026-11-01",
      referenceDate: new Date("2026-11-08"),
    };

    const normalScore = calculateB3Score(baseAsset);
    expect(normalScore.score).toBeGreaterThan(0);
    expect(normalScore.graham_price).toBeGreaterThan(0);
    expect(normalScore.bazin_price).toBeGreaterThan(0);

    // LPA <= 0
    const negLpa = calculateB3Score({ ...baseAsset, lpa: -2 });
    expect(negLpa.graham_price).toBe(0);

    // Dividendo zero
    const zeroDiv = calculateB3Score({ ...baseAsset, dividend_12m: 0, dividend_yield: 0 });
    expect(zeroDiv.bazin_price).toBe(0);

    // Preço zero
    const zeroPrice = calculateB3Score({ ...baseAsset, current_price: 0 });
    expect(zeroPrice.graham_upside).toBe(0);
    expect(zeroPrice.bazin_upside).toBe(0);

    // Extremos
    const extremeAsset = calculateB3Score({
      ...baseAsset,
      current_price: 1_000_000,
      lpa: 100_000,
      vpa: 500_000,
      roe: 200,
      dividend_yield: 150,
      dividend_12m: 10_000,
      pvp: 100,
      pl: 500,
    });
    expect(extremeAsset.score).toBeGreaterThan(0);
  });

  it("calculateAssetScore (Cripto): handles zero, negative and extreme values safely", () => {
    // Zero
    const zeroScore = calculateAssetScore({
      name: "ZeroCoin",
      symbol: "ZERO",
      marketCapUsd: 0,
      volume24hUsd: 0,
    });
    expect(zeroScore.totalScore).toBeGreaterThanOrEqual(0);
    expect(zeroScore.signal).toBe("ALTO RISCO");

    // Negativo (dados de mercado truncados/inválidos)
    const negScore = calculateAssetScore({
      name: "NegCoin",
      symbol: "NEG",
      marketCapUsd: -500,
      volume24hUsd: -100,
    });
    expect(negScore.totalScore).toBeGreaterThanOrEqual(0);

    // Extremos (Mega Cap)
    const extremeScore = calculateAssetScore({
      name: "Titan",
      symbol: "TTN",
      marketCapUsd: 2e12,
      volume24hUsd: 5e10,
    });
    expect(extremeScore.marketScore).toBe(30);
    expect(extremeScore.totalScore).toBeGreaterThanOrEqual(50);
  });
});
