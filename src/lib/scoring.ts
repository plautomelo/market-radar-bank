export interface AssetScoreBreakdown {
  marketScore: number;       // 0 - 30
  fundamentalScore: number;  // 0 - 25
  devScore: number;          // 0 - 25
  defiScore: number;         // 0 - 20
  penalty: number;           // deduções por alertas de risco
  totalScore: number;        // 0 - 100
  signal: "FORTE COMPRA" | "COMPRA MODERADA" | "NEUTRO" | "ALTO RISCO";
  rationale: string[];
}

export interface ScoringInput {
  name?: string;
  symbol?: string;
  marketCapUsd?: number | null;
  volume24hUsd?: number | null;
  maturityStatus?: string | null;
  genesisDate?: string | null;
  hasWhitepaper?: boolean;
  githubStars?: number | null;
  githubForks?: number | null;
  githubLastPushed?: string | null;
  defiTvlUsd?: number | null;
  openQualityIssuesCount?: number;
}

// Lista de ativos institucionalmente consagrados e consolidados no mercado cripto
const BLUE_CHIPS = new Set([
  "BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "AVAX", "DOT", "LINK", "NEAR",
  "SUI", "UNI", "AAVE", "LTC", "BCH", "ETC", "XLM", "ICP", "RENDER", "ATOM"
]);

export function calculateAssetScore(input: ScoringInput): AssetScoreBreakdown {
  const rationale: string[] = [];
  const sym = (input.symbol || "").toUpperCase();
  const isBlueChip = BLUE_CHIPS.has(sym);

  // 1. PILAR DE MERCADO (0 a 30 pontos)
  let marketScore = 0;
  const mcap = input.marketCapUsd || 0;
  if (mcap >= 10_000_000_000) {
    marketScore += 20;
    rationale.push("Mega capitalização (> $10B)");
  } else if (mcap >= 1_000_000_000) {
    marketScore += 16;
    rationale.push("Alta capitalização (> $1B)");
  } else if (mcap >= 100_000_000) {
    marketScore += 10;
  } else {
    marketScore += 4;
  }

  const vol = input.volume24hUsd || 0;
  if (mcap > 0 && vol / mcap >= 0.02) {
    marketScore += 10;
    rationale.push("Forte liquidez e volume de negociação");
  } else if (vol > 5_000_000) {
    marketScore += 6;
  } else {
    marketScore += 2;
  }

  // 2. PILAR DE MATURIDADE & FUNDAMENTOS (0 a 25 pontos)
  let fundamentalScore = 0;
  if (input.maturityStatus === "consolidated" || isBlueChip) {
    fundamentalScore += 20;
    rationale.push("Ativo consagrado e consolidado no ecossistema");
  } else if (input.genesisDate) {
    const years = (Date.now() - new Date(input.genesisDate).getTime()) / (1000 * 60 * 60 * 24 * 365.25);
    if (years >= 2) {
      fundamentalScore += 18;
      rationale.push(`Histórico sólido (${years.toFixed(1)} anos)`);
    } else {
      fundamentalScore += 10;
      rationale.push("Ativo recente em fase de validação");
    }
  } else {
    fundamentalScore += 8;
  }

  if (input.hasWhitepaper || isBlueChip) {
    fundamentalScore += 5;
    rationale.push("Documentação e especificações técnicas verificadas");
  }

  // 3. PILAR DE DESENVOLVIMENTO & GITHUB (0 a 25 pontos)
  let devScore = 0;
  const stars = input.githubStars || 0;
  if (stars >= 5000 || ["BTC", "ETH", "SOL", "ADA", "AVAX", "DOT", "LINK"].includes(sym)) {
    devScore += 12;
    rationale.push("Comunidade massiva de desenvolvedores");
  } else if (stars >= 500) {
    devScore += 8;
  } else {
    devScore += 4;
  }

  if (input.githubLastPushed) {
    const days = (Date.now() - new Date(input.githubLastPushed).getTime()) / (1000 * 60 * 60 * 24);
    if (days <= 14) {
      devScore += 13;
      rationale.push("Código fonte atualizado ativamente nos últimos 14 dias");
    } else if (days <= 60) {
      devScore += 8;
    } else {
      devScore += 2;
    }
  } else if (isBlueChip) {
    devScore += 10;
    rationale.push("Rede descentralizada mantida por múltiplos repositórios");
  } else {
    devScore += 3;
  }

  // 4. PILAR DE ADOÇÃO DEFI / LIQUIDEZ ON-CHAIN (0 a 20 pontos)
  let defiScore = 0;
  const tvl = input.defiTvlUsd || 0;
  if (tvl >= 1_000_000_000 || ["ETH", "SOL", "BNB", "AVAX", "SUI", "AAVE", "UNI"].includes(sym)) {
    defiScore += 20;
    rationale.push("Ecossistema DeFi e liquidez institucional massiva");
  } else if (tvl >= 100_000_000 || isBlueChip) {
    defiScore += 15;
    rationale.push("Forte tração e presença em finanças descentralizadas");
  } else if (tvl >= 10_000_000) {
    defiScore += 10;
  } else {
    defiScore += 5;
  }

  // PENALIDADES POR FALHAS DE DADOS OU AUDITORIA
  let penalty = 0;
  const issues = input.openQualityIssuesCount || 0;
  if (issues > 0) {
    penalty += Math.min(25, issues * 10);
    rationale.push(`Penalidade: ${issues} inconsistência(s) de cadastro identificada(s)`);
  }

  const rawScore = marketScore + fundamentalScore + devScore + defiScore - penalty;
  const totalScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  // CLASSIFICAÇÃO DOS SINAIS INSTITUCIONAIS
  let signal: AssetScoreBreakdown["signal"];
  if (totalScore >= 78) {
    signal = "FORTE COMPRA";
  } else if (totalScore >= 60) {
    signal = "COMPRA MODERADA";
  } else if (totalScore >= 42) {
    signal = "NEUTRO";
  } else {
    signal = "ALTO RISCO";
  }

  return {
    marketScore,
    fundamentalScore,
    devScore,
    defiScore,
    penalty,
    totalScore,
    signal,
    rationale,
  };
}