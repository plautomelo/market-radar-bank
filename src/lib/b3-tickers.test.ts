import { describe, expect, it } from "vitest";
import { validateB3Tickers } from "./b3-tickers";

describe("validação de tickers B3", () => {
  it("aceita tickers válidos e normaliza", () => {
    expect(validateB3Tickers([" bbas3 ", "HGLG11"])).toEqual(["BBAS3", "HGLG11"]);
  });
  it("rejeita tickers fora do padrão", () => {
    expect(() => validateB3Tickers(["../etc"])).toThrow();
    expect(() => validateB3Tickers(["ABC"])).toThrow();
    expect(() => validateB3Tickers(["ABCDEFGH"])).toThrow();
  });
  it("limita a 25 tickers", () => {
    expect(() => validateB3Tickers(Array(26).fill("PETR4"))).toThrow();
    expect(validateB3Tickers(Array(25).fill("PETR4"))).toHaveLength(25);
  });
});
