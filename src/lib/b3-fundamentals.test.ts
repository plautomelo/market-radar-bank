import { describe, expect, it } from "vitest";
import { calculateB3Score, isFundamentalsOutdated } from "./b3";

describe("Regra de Fundamentos Desatualizados (fundamentals_as_of)", () => {
  const baseAssetInput = {
    category: "AÃ‡ÃƒO" as const,
    sector: "Energia Elétrica",
    current_price: 30.0,
    dividend_yield: 9.5,
    dividend_12m: 3.5,
    pl: 6.0,
    pvp: 0.9,
    roe: 22.0,
    margem_liquida: 25.0,
    divida_liquida_ebitda: 1.5,
    liquidez_corrente: 2.0,
    lpa: 5.0,
    vpa: 33.3, // Graham = sqrt(22.5 * 5 * 33.3) = ~61.2 -> upside > 100%
  };

  it("data nula (null): deve marcar como desatualizado, suspender sinal de compra e emitir aviso âmbar", () => {
    const check = isFundamentalsOutdated(null);
    expect(check.outdated).toBe(true);
    expect(check.message).toContain("Fundamentos desatualizados (data da base desconhecida, provavelmente de 2024)");

    const result = calculateB3Score({
      ...baseAssetInput,
      fundamentals_as_of: null,
    });

    expect(result.is_fundamentals_outdated).toBe(true);
    expect(result.signal).toBe("NEUTRO");
    expect(result.signal).not.toBe("FORTE COMPRA");
    expect(result.signal).not.toBe("COMPRA MODERADA");
    expect(result.verdict).toContain("Fundamentos desatualizados");
    expect(result.cons[0]).toContain("Fundamentos desatualizados (data da base desconhecida, provavelmente de 2024)");
  });

  it("data recente (90 dias): deve manter sinais normais de Graham e Bazin", () => {
    const refDate = new Date("2026-11-08T12:00:00Z");
    const date90DaysAgo = new Date(refDate.getTime() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const check = isFundamentalsOutdated(date90DaysAgo, refDate);
    expect(check.outdated).toBe(false);
    expect(check.days).toBe(90);

    const result = calculateB3Score({
      ...baseAssetInput,
      fundamentals_as_of: date90DaysAgo,
      referenceDate: refDate,
    });

    expect(result.is_fundamentals_outdated).toBe(false);
    expect(result.signal).toBe("FORTE COMPRA");
    expect(result.verdict).not.toContain("Fundamentos desatualizados");
  });

  it("data antiga (200 dias): deve marcar como desatualizado, suspender FORTE COMPRA e alertar a data base", () => {
    const refDate = new Date("2026-11-08T12:00:00Z");
    const date200DaysAgo = new Date(refDate.getTime() - 200 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

    const check = isFundamentalsOutdated(date200DaysAgo, refDate);
    expect(check.outdated).toBe(true);
    expect(check.days).toBe(200);
    expect(check.message).toContain(`Fundamentos desatualizados (base: ${date200DaysAgo})`);

    const result = calculateB3Score({
      ...baseAssetInput,
      fundamentals_as_of: date200DaysAgo,
      referenceDate: refDate,
    });

    expect(result.is_fundamentals_outdated).toBe(true);
    expect(result.signal).toBe("NEUTRO");
    expect(result.signal).not.toBe("FORTE COMPRA");
    expect(result.cons[0]).toContain(`Fundamentos desatualizados (base: ${date200DaysAgo})`);
  });
});
