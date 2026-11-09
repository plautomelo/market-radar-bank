export interface YahooTradingPeriod {
  start?: number;
  end?: number;
}

export interface YahooMetaMarketInfo {
  regularMarketTime?: number;
  currentTradingPeriod?: {
    regular?: YahooTradingPeriod;
  };
  marketState?: string;
}

/**
 * Determina o estado oficial do pregão derivado exclusivamente dos dados do Yahoo Finance.
 * Retorna:
 * - "OPEN" se o instante atual estiver entre start e end do regularTradingPeriod, ou marketState === "REGULAR"
 * - "CLOSED" se houver regularTradingPeriod válido e estiver fora do intervalo (incluindo fins de semana e feriados)
 * - undefined se não houver dados confiáveis sobre períodos de negociação
 */
export function determineMarketState(
  meta?: YahooMetaMarketInfo | null,
  nowEpochSec: number = Math.floor(Date.now() / 1000)
): "OPEN" | "CLOSED" | undefined {
  if (!meta) return undefined;

  const regPeriod = meta.currentTradingPeriod?.regular;
  const start = regPeriod?.start;
  const end = regPeriod?.end;
  const hasValidPeriod =
    typeof start === "number" &&
    typeof end === "number" &&
    start > 0 &&
    end > start;

  if (hasValidPeriod) {
    if (nowEpochSec >= start && nowEpochSec <= end) {
      return "OPEN";
    }
    return "CLOSED";
  }

  if (typeof meta.marketState === "string" && meta.marketState.length > 0) {
    if (meta.marketState === "REGULAR") {
      return "OPEN";
    }
    if (["CLOSED", "POST", "PRE", "POSTPOST", "PREPRE"].includes(meta.marketState)) {
      return "CLOSED";
    }
  }

  return undefined;
}
