import { describe, expect, it } from "vitest";
import { maturityFromLaunch, nativeCanonicalKey, tokenCanonicalKey } from "./identity";

describe("identidade de ativos", () => {
  it("normaliza endereço EVM em minúsculas", () => {
    expect(tokenCanonicalKey("ethereum", "0xAbC", "evm")).toBe("token:ethereum:0xabc");
  });
  it("preserva maiúsculas em endereços Solana", () => {
    expect(tokenCanonicalKey("solana", "EPjFWdd5", "solana")).toBe("token:solana:EPjFWdd5");
  });
  it("mesmo contrato em redes diferentes gera chaves diferentes", () => {
    expect(tokenCanonicalKey("ethereum", "0xa", "evm")).not.toBe(tokenCanonicalKey("base", "0xa", "evm"));
  });
  it("ativo nativo usa rede + código", () => {
    expect(nativeCanonicalKey("bitcoin", "Bitcoin")).toBe("native:bitcoin:bitcoin");
  });
  it("2 anos ou mais = consolidado", () => {
    const now = new Date("2026-01-01");
    expect(maturityFromLaunch("2023-12-31", now)).toBe("consolidated");
    expect(maturityFromLaunch("2025-06-01", now)).toBe("recent");
    expect(maturityFromLaunch(null, now)).toBe("unknown");
  });
});
