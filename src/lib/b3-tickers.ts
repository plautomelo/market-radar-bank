export const B3_TICKER_REGEX = /^[A-Z0-9]{4,7}$/;
export const B3_MAX_TICKERS = 25;

export function validateB3Tickers(input: unknown): string[] {
  if (!Array.isArray(input)) throw new Error("Lista de tickers inválida.");
  if (input.length > B3_MAX_TICKERS) throw new Error(`Máximo de ${B3_MAX_TICKERS} tickers por chamada.`);
  return input.map((t) => {
    const clean = String(t ?? "").trim().toUpperCase();
    if (!B3_TICKER_REGEX.test(clean)) throw new Error(`Ticker inválido: ${clean.slice(0, 12)}`);
    return clean;
  });
}
