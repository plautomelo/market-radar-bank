// Regras de identidade de ativos. Nunca usar apenas o símbolo.
export type NetworkFamily = "evm" | "utxo" | "solana" | "move" | "cosmos" | "substrate" | "other";

export function normalizeAddress(address: string, family: NetworkFamily): string {
  const a = address.trim();
  // Endereços EVM são hexadecimais e insensíveis a maiúsculas; outros formatos (ex. base58) são sensíveis.
  return family === "evm" ? a.toLowerCase() : a;
}

export function tokenCanonicalKey(networkSlug: string, address: string, family: NetworkFamily) {
  return `token:${networkSlug}:${normalizeAddress(address, family)}`;
}

export function nativeCanonicalKey(networkSlug: string, nativeCode: string) {
  return `native:${networkSlug}:${nativeCode.trim().toLowerCase()}`;
}

export function slugify(input: string) {
  return input.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || "unknown";
}

/** Classifica maturidade pela data de lançamento: padrão 2 anos ou mais = consolidado (configurável via MATURITY_YEARS_THRESHOLD). */
export function maturityFromLaunch(
  launch: string | null | undefined,
  now = new Date(),
  thresholdYears = (typeof process !== "undefined" && process.env?.["MATURITY_YEARS_THRESHOLD"])
    ? Number(process.env["MATURITY_YEARS_THRESHOLD"])
    : 2
) {
  if (!launch) return "unknown" as const;
  const d = new Date(launch);
  if (Number.isNaN(d.getTime())) return "unknown" as const;
  const years = (now.getTime() - d.getTime()) / (365.25 * 24 * 3600 * 1000);
  return years >= thresholdYears ? ("consolidated" as const) : ("recent" as const);
} 