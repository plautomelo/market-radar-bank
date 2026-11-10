import * as z from "zod";

export const collectionRequest = z.object({
  provider: z.enum(["coingecko", "defillama", "github"]),
}).strict();
export type CollectionProvider = z.infer<typeof collectionRequest>["provider"];
export const COLLECTION_SCHEDULES = {
  coingecko: { cron: "0 */2 * * *", label: "A cada 2 horas", limit: 100 },
  defillama: { cron: "15 */6 * * *", label: "A cada 6 horas", limit: 100 },
  github: { cron: "0 4 * * *", label: "Diariamente às 04:00 UTC", limit: 25 },
} as const;

export function nextCollectionAt(provider: CollectionProvider, now = new Date()): string {
  const next = new Date(now);
  next.setUTCSeconds(0, 0);
  next.setUTCMinutes(provider === "defillama" ? 15 : 0);
  if (provider === "github") {
    next.setUTCHours(4);
    if (next <= now) next.setUTCDate(next.getUTCDate() + 1);
  } else {
    const step = provider === "coingecko" ? 2 : 6;
    next.setUTCHours(Math.floor(now.getUTCHours() / step) * step);
    if (next <= now) next.setUTCHours(next.getUTCHours() + step);
  }
  return next.toISOString();
}