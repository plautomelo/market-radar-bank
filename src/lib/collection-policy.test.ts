import { describe, expect, it } from "vitest";
import { COLLECTION_SCHEDULES, collectionRequest, nextCollectionAt } from "./collection-policy";

describe("agendamento de coletas", () => {
  it("CoinGecko executa a cada duas horas", () => {
    expect(COLLECTION_SCHEDULES.coingecko.cron).toBe("0 */2 * * *");
    expect(nextCollectionAt("coingecko", new Date("2026-11-10T03:30:00Z"))).toBe("2026-11-10T04:00:00.000Z");
  });
  it("DefiLlama executa a cada seis horas", () => {
    expect(COLLECTION_SCHEDULES.defillama.cron).toBe("15 */6 * * *");
    expect(nextCollectionAt("defillama", new Date("2026-11-10T06:16:00Z"))).toBe("2026-11-10T12:15:00.000Z");
  });
  it("GitHub executa uma vez ao dia às 04h UTC", () => {
    expect(COLLECTION_SCHEDULES.github.cron).toBe("0 4 * * *");
    expect(nextCollectionAt("github", new Date("2026-11-10T04:00:00Z"))).toBe("2026-11-11T04:00:00.000Z");
  });
  it("rejeita fonte desconhecida e parâmetros extras", () => {
    expect(collectionRequest.safeParse({ provider: "b3" }).success).toBe(false);
    expect(collectionRequest.safeParse({ provider: "github", limit: 500 }).success).toBe(false);
  });
});