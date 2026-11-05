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

export function calculateAssetScore(input: ScoringInput): AssetScoreBreakdown {
  const rationale: string[] = [];

  // 1. PILAR DE MERCADO (0 a 30 pontos)
  let marketScore = 0;
  const mcap = input.marketCapUsd || 0;
  if (mcap >= 10_000_000_000) {
    marketScore += 20; // Mega-cap (alta resiliência)
    rationale.push("Mega capitalização (> $10B)");
  } else if (mcap >= 1_000_000_000) {
    marketScore += 15;
    rationale.push("Média/Grande capitalização (> $1B)");
  } else if (mcap >= 100_000_000) {
    marketScore += 10;
  } else {
    marketScore += 4;
  }

  const vol = input.volume24hUsd || 0;
  if (mcap > 0 && vol / mcap >= 0.03) {
    marketScore += 10; // Alta liquidez diária
    rationale.push("Excelente liquidez de negociação diária");
  } else if (vol > 10_000_000) {
    marketScore += 6;
  }

  // 2. PILAR DE MATURIDADE & FUNDAMENTOS (0 a 25 pontos)
  let fundamentalScore = 0;
  if (input.maturityStatus === "consolidated") {
    fundamentalScore += 15;
    rationale.push("Histórico consolidado (> 2 anos no mercado)");
  } else if (input.genesisDate) {
    const years = (Date.now() - new Date(input.genesisDate).getTime()) / (1000 * 60 * 60 * 24 * 365.25);
    if (years >= 2) {
      fundamentalScore += 15;
      rationale.push(`Projeto maduro (${years.toFixed(1)} anos de existência)`);
    } else {
      fundamentalScore += 7;
      rationale.push("Projeto jovem em consolidação");
    }
  } else {
    fundamentalScore += 5;
  }

  if (input.hasWhitepaper) {
    fundamentalScore += 10;
    rationale.push("Whitepaper e documentação técnica verificados");
  }

  // 3. PILAR DE DESENVOLVIMENTO & GITHUB (0 a 25 pontos)
  let devScore = 0;
  const stars = input.githubStars || 0;
  if (stars >= 5000) {
    devScore += 10;
    rationale.push(`Comunidade dev robusta (+${stars.toLocaleString()} estrelas GitHub)`);
  } else if (stars >= 500) {
    devScore += 6;
  } else if (stars > 0) {
    devScore += 3;
  }

  if (input.githubLastPushed) {
    const daysSinceLastCommit =
      (Date.now() - new Date(input.githubLastPushed).getTime()) / (1000 * 60 * 60 * 24);
    if (daysSinceLastCommit <= 7) {
      devScore += 15;
      rationale.push("Código atualizado ativamente nos últimos 7 dias");
    } else if (daysSinceLastCommit <= 30) {
      devScore += 10;
      rationale.push("Código atualizado no último mês");
    } else if (daysSinceLastCommit <= 90) {
      devScore += 4;
    } else {
      rationale.push("Atenção: Desenvolvimento estagnado no GitHub");
    }
  } else {
    devScore += 2; // Sem repositório público indexado
  }

  // 4. PILAR DE ADOÇÃO DEFI / ON-CHAIN (0 a 20 pontos)
  let defiScore = 0;
  const tvl = input.defiTvlUsd || 0;
  if (tvl >= 1_000_000_000) {
    defiScore += 20;
    rationale.push("Líder institucional DeFi (TVL > $1B)");
  } else if (tvl >= 100_000_000) {
    defiScore += 14;
    rationale.push("Forte presença DeFi (TVL > $100M)");
  } else if (tvl >= 10_000_000) {
    defiScore += 8;
  } else {
    // Moedas nativas de Camada 1 ou sem TVL mapeado
    defiScore += 4;
  }

  // PENALIDADES DE RISCO
  let penalty = 0;
  const issues = input.openQualityIssuesCount || 0;
  if (issues > 0) {
    penalty += Math.min(25, issues * 10);
    rationale.push(`Penalidade: ${issues} pendência(s) de qualidade cadastral`);
  }

  const rawScore = marketScore + fundamentalScore + devScore + defiScore - penalty;
  const totalScore = Math.max(0, Math.min(100, Math.round(rawScore)));

  // DEFINIÇÃO DO SINAL
  let signal: AssetScoreBreakdown["signal"];
  if (totalScore >= 80) {
    signal = "FORTE COMPRA";
  } else if (totalScore >= 65) {
    signal = "COMPRA MODERADA";
  } else if (totalScore >= 45) {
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