// Motor Analítico Institucional B3 - Longevitys Bank
// Métodos: Graham, Bazin, Barsi (BEST), Buffett & Greenblatt
import { supabase } from "@/integrations/supabase/client";

export type B3Category = "AÇÃO" | "FII";

export interface B3Stock {
  ticker: string;
  name: string;
  sector: string;
  category: B3Category;
  current_price: number;
  change_24h: number;
  dividend_yield: number; // DY 12M em %
  dividend_12m: number;   // Total em R$ pago por cota nos últimos 12 meses
  pl: number;             // Preço / Lucro
  pvp: number;            // Preço / Valor Patrimonial
  roe: number;            // Retorno sobre Patrimônio Líquido em %
  margem_liquida: number; // Margem Líquida em %
  divida_liquida_ebitda: number; // Alavancagem
  liquidez_corrente: number;
  lpa: number;            // Lucro por Ação
  vpa: number;            // Valor Patrimonial por Ação
  graham_price: number;   // Preço Justo de Graham
  bazin_price: number;    // Preço Teto de Bazin (DY 6%)
  graham_upside: number;  // Potencial até o preço Graham em %
  bazin_upside: number;   // Potencial até o teto Bazin em %
  score: number;          // 0 a 100
  signal: "FORTE COMPRA" | "COMPRA MODERADA" | "NEUTRO" | "ALTO RISCO";
  rationale: string[];
  is_best_sector: boolean; // Setor Perene (Bancos, Energia, Saneamento, Seguros, Telecom)
  is_custom?: boolean;     // Ativo adicionado pelo usuário
}

// 1. Preço Justo de Benjamin Graham: raiz(22.5 * LPA * VPA)
export function calculateGrahamPrice(lpa: number, vpa: number): number {
  if (lpa <= 0 || vpa <= 0) return 0;
  return Number(Math.sqrt(22.5 * lpa * vpa).toFixed(2));
}

// 2. Preço Teto de Décio Bazin: Dividendo 12M / 0.06 (Garante no mínimo 6% ao ano de DY)
export function calculateBazinPrice(dividend12m: number): number {
  if (dividend12m <= 0) return 0;
  return Number((dividend12m / 0.06).toFixed(2));
}

// 3. Algoritmo Quantitativo de Avaliação Institucional B3 (0 a 100)
export function calculateB3Score(input: {
  category: B3Category;
  sector: string;
  current_price: number;
  dividend_yield: number;
  dividend_12m: number;
  pl: number;
  pvp: number;
  roe: number;
  margem_liquida: number;
  divida_liquida_ebitda: number;
  liquidez_corrente: number;
  lpa: number;
  vpa: number;
}): {
  score: number;
  signal: "FORTE COMPRA" | "COMPRA MODERADA" | "NEUTRO" | "ALTO RISCO";
  rationale: string[];
  graham_price: number;
  bazin_price: number;
  graham_upside: number;
  bazin_upside: number;
  is_best_sector: boolean;
} {
  const rationale: string[] = [];
  let score = 0;

  const graham = calculateGrahamPrice(input.lpa, input.vpa);
  const bazin = calculateBazinPrice(input.dividend_12m);

  const grahamUpside =
    input.current_price > 0 && graham > 0
      ? Number((((graham - input.current_price) / input.current_price) * 100).toFixed(1))
      : 0;

  const bazinUpside =
    input.current_price > 0 && bazin > 0
      ? Number((((bazin - input.current_price) / input.current_price) * 100).toFixed(1))
      : 0;

  const BEST_SECTORS = [
    "Bancos",
    "Financeiro / Bancos",
    "Energia Elétrica",
    "Saneamento",
    "Seguros",
    "Telecomunicações",
    "Imobiliário",
  ];
  const isBest = BEST_SECTORS.some((s) => input.sector.toLowerCase().includes(s.toLowerCase()));

  // PILAR 1: DIVIDENDOS & PROVENTOS (0 a 30 pontos)
  if (input.dividend_yield >= 10) {
    score += 30;
    rationale.push(`Dividend Yield extraordinário (${input.dividend_yield.toFixed(1)}% a.a.)`);
  } else if (input.dividend_yield >= 7.5) {
    score += 26;
    rationale.push(`Excelente remuneração em dividendos (${input.dividend_yield.toFixed(1)}% a.a.)`);
  } else if (input.dividend_yield >= 6.0) {
    score += 20;
    rationale.push(`Atende ao critério de corte de 6% do Método Décio Bazin`);
  } else if (input.dividend_yield >= 4.0) {
    score += 10;
    rationale.push(`Dividend Yield moderado (${input.dividend_yield.toFixed(1)}% a.a.)`);
  } else {
    rationale.push(`Dividend Yield abaixo da média (${input.dividend_yield.toFixed(1)}% a.a.)`);
  }

  // PILAR 2: PREÇO & MARGEM DE SEGURANÇA GRAHAM/BAZIN (0 a 25 pontos)
  if (bazin > 0 && input.current_price <= bazin) {
    score += 12;
    rationale.push(`Abaixo do Preço Teto Bazin (R$ ${bazin.toFixed(2)}) com margem positiva`);
  }
  if (graham > 0 && input.current_price <= graham) {
    score += 8;
    rationale.push(`Desconto sobre o Preço Justo Graham (R$ ${graham.toFixed(2)})`);
  }
  if (input.pl > 0 && input.pl <= 8) {
    score += 5;
    rationale.push(`Preço/Lucro atrativo (P/L ${input.pl.toFixed(1)}x)`);
  }

  // PILAR 3: RENTABILIDADE & ROE (0 a 25 pontos)
  if (input.category === "FII") {
    if (input.pvp >= 0.85 && input.pvp <= 1.05) {
      score += 25;
      rationale.push(`P/VP equilibrado para FII (${input.pvp.toFixed(2)}x) sem ágio excessivo`);
    } else if (input.pvp < 0.85) {
      score += 20;
      rationale.push(`FII negociando com forte desconto patrimonial (P/VP ${input.pvp.toFixed(2)}x)`);
    } else {
      score += 10;
      rationale.push(`FII negociando com ágio sobre valor patrimonial`);
    }
  } else {
    if (input.roe >= 20) {
      score += 15;
      rationale.push(`Rentabilidade sobre Patrimônio espetacular (ROE ${input.roe.toFixed(1)}%)`);
    } else if (input.roe >= 14) {
      score += 10;
      rationale.push(`ROE consistente de empresa resiliente (${input.roe.toFixed(1)}%)`);
    } else if (input.roe > 0) {
      score += 5;
    }

    if (input.margem_liquida >= 20) {
      score += 10;
      rationale.push(`Margem líquida de alta rentabilidade (${input.margem_liquida.toFixed(1)}%)`);
    } else if (input.margem_liquida >= 10) {
      score += 6;
      rationale.push(`Margem líquida saudável (${input.margem_liquida.toFixed(1)}%)`);
    }
  }

  // PILAR 4: SAÚDE FINANCEIRA & RISCO DE DÍVIDA (0 a 20 pontos)
  if (input.category === "FII") {
    score += 15;
  } else {
    if (input.divida_liquida_ebitda <= 1.5 && input.divida_liquida_ebitda >= 0) {
      score += 15;
      rationale.push(`Endividamento baixo e seguro (Dívida/EBITDA ${input.divida_liquida_ebitda.toFixed(1)}x)`);
    } else if (input.divida_liquida_ebitda <= 2.5) {
      score += 10;
      rationale.push(`Endividamento sob controle dentro do limite de prudência`);
    } else if (input.divida_liquida_ebitda > 3.5) {
      score = Math.max(0, score - 15);
      rationale.push(`Alerta de Risco: Dívida Líquida elevada (${input.divida_liquida_ebitda.toFixed(1)}x EBITDA)`);
    }

    if (input.liquidez_corrente >= 1.3) {
      score += 5;
    }
  }

  // BÔNUS SETOR PERENE BEST (Luiz Barsi)
  if (isBest) {
    score = Math.min(100, score + 5);
    rationale.push(`Setor perene à prova de crises econômicas (Estratégia BEST)`);
  }

  score = Math.min(100, Math.max(0, Math.round(score)));

  let signal: "FORTE COMPRA" | "COMPRA MODERADA" | "NEUTRO" | "ALTO RISCO" = "NEUTRO";
  if (score >= 80) signal = "FORTE COMPRA";
  else if (score >= 65) signal = "COMPRA MODERADA";
  else if (score < 45) signal = "ALTO RISCO";

  return {
    score,
    signal,
    rationale,
    graham_price: graham,
    bazin_price: bazin,
    graham_upside: grahamUpside,
    bazin_upside: bazinUpside,
    is_best_sector: isBest,
  };
}

// CATÁLOGO ABRANGENTE DA B3 COM OS ATIVOS MAIS NEGOCIADOS NO BRASIL E NO NUBANK
export const DEFAULT_B3_ASSETS_DATA: Omit<B3Stock, "score" | "signal" | "rationale" | "graham_price" | "bazin_price" | "graham_upside" | "bazin_upside" | "is_best_sector">[] = [
  // --- BANCOS E FINANCEIRO ---
  {
    ticker: "BBAS3",
    name: "Banco do Brasil",
    sector: "Financeiro / Bancos",
    category: "AÇÃO",
    current_price: 27.80,
    change_24h: 0.72,
    dividend_yield: 10.4,
    dividend_12m: 2.89,
    pl: 4.1,
    pvp: 0.78,
    roe: 21.2,
    margem_liquida: 14.8,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 1.2,
    lpa: 6.78,
    vpa: 35.64,
  },
  {
    ticker: "ITUB4",
    name: "Itaú Unibanco PN",
    sector: "Financeiro / Bancos",
    category: "AÇÃO",
    current_price: 35.20,
    change_24h: 0.45,
    dividend_yield: 8.6,
    dividend_12m: 3.02,
    pl: 8.2,
    pvp: 1.62,
    roe: 21.8,
    margem_liquida: 22.4,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 1.3,
    lpa: 4.29,
    vpa: 21.72,
  },
  {
    ticker: "ITSA4",
    name: "Itaúsa PN",
    sector: "Financeiro / Holdings",
    category: "AÇÃO",
    current_price: 10.45,
    change_24h: 0.38,
    dividend_yield: 8.9,
    dividend_12m: 0.93,
    pl: 6.8,
    pvp: 1.15,
    roe: 18.2,
    margem_liquida: 95.0,
    divida_liquida_ebitda: 0.2,
    liquidez_corrente: 1.5,
    lpa: 1.54,
    vpa: 9.08,
  },
  {
    ticker: "BBDC4",
    name: "Banco Bradesco PN",
    sector: "Financeiro / Bancos",
    category: "AÇÃO",
    current_price: 14.65,
    change_24h: -0.34,
    dividend_yield: 6.8,
    dividend_12m: 0.99,
    pl: 9.8,
    pvp: 0.92,
    roe: 11.4,
    margem_liquida: 12.1,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 1.2,
    lpa: 1.49,
    vpa: 15.92,
  },
  {
    ticker: "SANB11",
    name: "Banco Santander Unit",
    sector: "Financeiro / Bancos",
    category: "AÇÃO",
    current_price: 28.90,
    change_24h: 0.15,
    dividend_yield: 7.2,
    dividend_12m: 2.08,
    pl: 9.1,
    pvp: 1.18,
    roe: 14.6,
    margem_liquida: 16.5,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 1.15,
    lpa: 3.17,
    vpa: 24.49,
  },
  {
    ticker: "BPAC11",
    name: "BTG Pactual Unit",
    sector: "Financeiro / Bancos",
    category: "AÇÃO",
    current_price: 36.80,
    change_24h: 0.85,
    dividend_yield: 5.4,
    dividend_12m: 1.98,
    pl: 11.8,
    pvp: 2.35,
    roe: 22.5,
    margem_liquida: 45.0,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 1.4,
    lpa: 3.12,
    vpa: 15.65,
  },
  {
    ticker: "B3SA3",
    name: "B3 S.A. Brasil Bolsa Balcão",
    sector: "Financeiro / Mercados",
    category: "AÇÃO",
    current_price: 11.20,
    change_24h: -0.18,
    dividend_yield: 6.5,
    dividend_12m: 0.73,
    pl: 14.2,
    pvp: 3.10,
    roe: 21.0,
    margem_liquida: 42.0,
    divida_liquida_ebitda: 0.8,
    liquidez_corrente: 1.6,
    lpa: 0.79,
    vpa: 3.61,
  },
  {
    ticker: "CXSE3",
    name: "Caixa Seguridade",
    sector: "Seguros",
    category: "AÇÃO",
    current_price: 15.10,
    change_24h: 0.65,
    dividend_yield: 8.9,
    dividend_12m: 1.34,
    pl: 11.2,
    pvp: 3.42,
    roe: 48.2,
    margem_liquida: 72.4,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 2.4,
    lpa: 1.35,
    vpa: 4.41,
  },
  {
    ticker: "BBSE3",
    name: "BB Seguridade",
    sector: "Seguros",
    category: "AÇÃO",
    current_price: 36.40,
    change_24h: -0.10,
    dividend_yield: 9.8,
    dividend_12m: 3.56,
    pl: 8.8,
    pvp: 6.12,
    roe: 74.5,
    margem_liquida: 68.2,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 1.9,
    lpa: 4.13,
    vpa: 5.94,
  },

  // --- ENERGIA ELÉTRICA ---
  {
    ticker: "TAEE11",
    name: "Transmissora Aliança (Taesa)",
    sector: "Energia Elétrica",
    category: "AÇÃO",
    current_price: 34.60,
    change_24h: 0.28,
    dividend_yield: 10.8,
    dividend_12m: 3.73,
    pl: 9.4,
    pvp: 1.68,
    roe: 18.4,
    margem_liquida: 38.6,
    divida_liquida_ebitda: 3.1,
    liquidez_corrente: 1.85,
    lpa: 3.68,
    vpa: 20.59,
  },
  {
    ticker: "CPLE6",
    name: "Copel Energia PNB",
    sector: "Energia Elétrica",
    category: "AÇÃO",
    current_price: 9.85,
    change_24h: 1.12,
    dividend_yield: 8.2,
    dividend_12m: 0.81,
    pl: 7.8,
    pvp: 1.12,
    roe: 15.6,
    margem_liquida: 19.4,
    divida_liquida_ebitda: 2.1,
    liquidez_corrente: 1.45,
    lpa: 1.26,
    vpa: 8.79,
  },
  {
    ticker: "EGIE3",
    name: "Engie Brasil Energia",
    sector: "Energia Elétrica",
    category: "AÇÃO",
    current_price: 43.10,
    change_24h: -0.22,
    dividend_yield: 7.6,
    dividend_12m: 3.27,
    pl: 10.2,
    pvp: 2.85,
    roe: 28.5,
    margem_liquida: 29.8,
    divida_liquida_ebitda: 2.3,
    liquidez_corrente: 1.65,
    lpa: 4.22,
    vpa: 15.12,
  },
  {
    ticker: "TRPL4",
    name: "ISA CTEEP (Transmissão Paulista)",
    sector: "Energia Elétrica",
    category: "AÇÃO",
    current_price: 25.40,
    change_24h: 0.55,
    dividend_yield: 9.5,
    dividend_12m: 2.41,
    pl: 6.9,
    pvp: 0.98,
    roe: 16.2,
    margem_liquida: 42.1,
    divida_liquida_ebitda: 2.4,
    liquidez_corrente: 2.1,
    lpa: 3.68,
    vpa: 25.91,
  },
  {
    ticker: "CMIG4",
    name: "Cemig PN",
    sector: "Energia Elétrica",
    category: "AÇÃO",
    current_price: 10.40,
    change_24h: 0.48,
    dividend_yield: 11.2,
    dividend_12m: 1.16,
    pl: 5.6,
    pvp: 1.05,
    roe: 19.8,
    margem_liquida: 16.2,
    divida_liquida_ebitda: 1.3,
    liquidez_corrente: 1.35,
    lpa: 1.85,
    vpa: 9.90,
  },
  {
    ticker: "ALUP11",
    name: "Alupar Investimento Unit",
    sector: "Energia Elétrica",
    category: "AÇÃO",
    current_price: 31.20,
    change_24h: 0.32,
    dividend_yield: 7.4,
    dividend_12m: 2.31,
    pl: 8.5,
    pvp: 1.25,
    roe: 14.8,
    margem_liquida: 25.0,
    divida_liquida_ebitda: 2.9,
    liquidez_corrente: 2.0,
    lpa: 3.67,
    vpa: 24.96,
  },
  {
    ticker: "EQTL3",
    name: "Equatorial Energia",
    sector: "Energia Elétrica",
    category: "AÇÃO",
    current_price: 32.50,
    change_24h: -0.15,
    dividend_yield: 4.8,
    dividend_12m: 1.56,
    pl: 12.4,
    pvp: 1.75,
    roe: 16.0,
    margem_liquida: 12.0,
    divida_liquida_ebitda: 3.2,
    liquidez_corrente: 1.4,
    lpa: 2.62,
    vpa: 18.57,
  },
  {
    ticker: "ELET3",
    name: "Eletrobras ON",
    sector: "Energia Elétrica",
    category: "AÇÃO",
    current_price: 39.80,
    change_24h: 0.60,
    dividend_yield: 5.2,
    dividend_12m: 2.07,
    pl: 13.5,
    pvp: 0.82,
    roe: 6.8,
    margem_liquida: 14.5,
    divida_liquida_ebitda: 2.1,
    liquidez_corrente: 1.5,
    lpa: 2.95,
    vpa: 48.53,
  },

  // --- SANEAMENTO E TELECOM ---
  {
    ticker: "SAPR11",
    name: "Sanepar Unit",
    sector: "Saneamento",
    category: "AÇÃO",
    current_price: 29.10,
    change_24h: 0.40,
    dividend_yield: 7.8,
    dividend_12m: 2.27,
    pl: 5.8,
    pvp: 0.85,
    roe: 16.4,
    margem_liquida: 24.6,
    divida_liquida_ebitda: 1.6,
    liquidez_corrente: 1.6,
    lpa: 5.01,
    vpa: 34.23,
  },
  {
    ticker: "SBSP3",
    name: "Sabesp",
    sector: "Saneamento",
    category: "AÇÃO",
    current_price: 92.40,
    change_24h: 1.25,
    dividend_yield: 4.2,
    dividend_12m: 3.88,
    pl: 14.5,
    pvp: 1.85,
    roe: 13.8,
    margem_liquida: 21.0,
    divida_liquida_ebitda: 1.8,
    liquidez_corrente: 1.5,
    lpa: 6.37,
    vpa: 49.94,
  },
  {
    ticker: "CSMG3",
    name: "Copasa Minas Gerais",
    sector: "Saneamento",
    category: "AÇÃO",
    current_price: 21.50,
    change_24h: 0.25,
    dividend_yield: 9.6,
    dividend_12m: 2.06,
    pl: 6.2,
    pvp: 0.95,
    roe: 15.8,
    margem_liquida: 18.5,
    divida_liquida_ebitda: 1.4,
    liquidez_corrente: 1.4,
    lpa: 3.47,
    vpa: 22.63,
  },
  {
    ticker: "VIVT3",
    name: "Telefônica Brasil (Vivo)",
    sector: "Telecomunicações",
    category: "AÇÃO",
    current_price: 53.80,
    change_24h: 0.18,
    dividend_yield: 7.4,
    dividend_12m: 3.98,
    pl: 15.8,
    pvp: 1.25,
    roe: 8.6,
    margem_liquida: 10.4,
    divida_liquida_ebitda: 0.6,
    liquidez_corrente: 1.1,
    lpa: 3.40,
    vpa: 43.04,
  },

  // --- PETRÓLEO, GÁS & COMMODITIES ---
  {
    ticker: "PETR4",
    name: "Petrobras PN",
    sector: "Petróleo & Gás",
    category: "AÇÃO",
    current_price: 36.50,
    change_24h: -0.45,
    dividend_yield: 14.8,
    dividend_12m: 5.40,
    pl: 4.2,
    pvp: 1.18,
    roe: 28.6,
    margem_liquida: 22.8,
    divida_liquida_ebitda: 0.9,
    liquidez_corrente: 1.45,
    lpa: 8.69,
    vpa: 30.93,
  },
  {
    ticker: "PRIO3",
    name: "PRIO (PetroRio)",
    sector: "Petróleo & Gás",
    category: "AÇÃO",
    current_price: 60.50,
    change_24h: 1.15,
    dividend_yield: 1.5,
    dividend_12m: 0.90,
    pl: 7.8,
    pvp: 1.85,
    roe: 29.5,
    margem_liquida: 45.0,
    divida_liquida_ebitda: 0.8,
    liquidez_corrente: 1.9,
    lpa: 7.75,
    vpa: 32.70,
  },
  {
    ticker: "CSAN3",
    name: "Cosan",
    sector: "Agronegócio & Energia",
    category: "AÇÃO",
    current_price: 11.80,
    change_24h: -0.90,
    dividend_yield: 4.5,
    dividend_12m: 0.53,
    pl: 8.5,
    pvp: 1.10,
    roe: 12.0,
    margem_liquida: 7.5,
    divida_liquida_ebitda: 3.4,
    liquidez_corrente: 1.3,
    lpa: 1.38,
    vpa: 10.72,
  },
  {
    ticker: "VALE3",
    name: "Vale S.A.",
    sector: "Mineração & Siderurgia",
    category: "AÇÃO",
    current_price: 58.20,
    change_24h: 0.85,
    dividend_yield: 9.8,
    dividend_12m: 5.70,
    pl: 6.4,
    pvp: 1.28,
    roe: 19.8,
    margem_liquida: 24.2,
    divida_liquida_ebitda: 0.7,
    liquidez_corrente: 1.55,
    lpa: 9.09,
    vpa: 45.46,
  },
  {
    ticker: "GGBR4",
    name: "Gerdau PN",
    sector: "Mineração & Siderurgia",
    category: "AÇÃO",
    current_price: 24.15,
    change_24h: 0.50,
    dividend_yield: 7.2,
    dividend_12m: 1.74,
    pl: 7.1,
    pvp: 0.95,
    roe: 14.5,
    margem_liquida: 11.2,
    divida_liquida_ebitda: 0.5,
    liquidez_corrente: 2.2,
    lpa: 3.40,
    vpa: 25.42,
  },
  {
    ticker: "KLBN11",
    name: "Klabin Unit",
    sector: "Papel & Celulose",
    category: "AÇÃO",
    current_price: 17.60,
    change_24h: -0.62,
    dividend_yield: 7.5,
    dividend_12m: 1.32,
    pl: 8.9,
    pvp: 1.85,
    roe: 22.0,
    margem_liquida: 16.5,
    divida_liquida_ebitda: 3.2,
    liquidez_corrente: 2.4,
    lpa: 1.97,
    vpa: 9.51,
  },
  {
    ticker: "SUZB3",
    name: "Suzano S.A.",
    sector: "Papel & Celulose",
    category: "AÇÃO",
    current_price: 56.40,
    change_24h: 0.75,
    dividend_yield: 3.8,
    dividend_12m: 2.14,
    pl: 9.4,
    pvp: 1.65,
    roe: 18.5,
    margem_liquida: 15.0,
    divida_liquida_ebitda: 3.1,
    liquidez_corrente: 2.1,
    lpa: 6.00,
    vpa: 34.18,
  },

  // --- INDÚSTRIA, CONSUMO & SAÚDE ---
  {
    ticker: "WEGE3",
    name: "WEG S.A.",
    sector: "Bens Industriais",
    category: "AÇÃO",
    current_price: 48.20,
    change_24h: 1.35,
    dividend_yield: 2.4,
    dividend_12m: 1.15,
    pl: 32.5,
    pvp: 8.85,
    roe: 31.4,
    margem_liquida: 18.2,
    divida_liquida_ebitda: -0.2,
    liquidez_corrente: 2.3,
    lpa: 1.48,
    vpa: 5.44,
  },
  {
    ticker: "ABEV3",
    name: "Ambev S.A.",
    sector: "Alimentos & Bebidas",
    category: "AÇÃO",
    current_price: 11.95,
    change_24h: 0.20,
    dividend_yield: 6.3,
    dividend_12m: 0.75,
    pl: 12.8,
    pvp: 1.95,
    roe: 15.8,
    margem_liquida: 18.0,
    divida_liquida_ebitda: -0.1,
    liquidez_corrente: 1.25,
    lpa: 0.93,
    vpa: 6.12,
  },
  {
    ticker: "MGLU3",
    name: "Magazine Luiza",
    sector: "Varejo",
    category: "AÇÃO",
    current_price: 5.60,
    change_24h: -1.40,
    dividend_yield: 0,
    dividend_12m: 0,
    pl: -15.0,
    pvp: 0.85,
    roe: -4.5,
    margem_liquida: -1.2,
    divida_liquida_ebitda: 2.8,
    liquidez_corrente: 1.4,
    lpa: -0.37,
    vpa: 6.58,
  },
  {
    ticker: "LREN3",
    name: "Lojas Renner",
    sector: "Varejo",
    category: "AÇÃO",
    current_price: 16.80,
    change_24h: 0.45,
    dividend_yield: 4.8,
    dividend_12m: 0.80,
    pl: 14.5,
    pvp: 1.45,
    roe: 10.5,
    margem_liquida: 8.2,
    divida_liquida_ebitda: 1.1,
    liquidez_corrente: 1.6,
    lpa: 1.15,
    vpa: 11.58,
  },
  {
    ticker: "RENT3",
    name: "Localiza Rent a Car",
    sector: "Locação de Veículos",
    category: "AÇÃO",
    current_price: 41.50,
    change_24h: 0.30,
    dividend_yield: 3.9,
    dividend_12m: 1.62,
    pl: 15.2,
    pvp: 1.75,
    roe: 12.0,
    margem_liquida: 7.8,
    divida_liquida_ebitda: 3.2,
    liquidez_corrente: 1.5,
    lpa: 2.73,
    vpa: 23.71,
  },

  // --- FUNDOS IMOBILIÁRIOS (FIIS) ---
  {
    ticker: "MXRF11",
    name: "Maxi Renda FII",
    sector: "Imobiliário / Títulos & Papel",
    category: "FII",
    current_price: 10.15,
    change_24h: -0.10,
    dividend_yield: 12.2,
    dividend_12m: 1.23,
    pl: 8.9,
    pvp: 1.02,
    roe: 12.5,
    margem_liquida: 88.0,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 1.8,
    lpa: 1.14,
    vpa: 9.95,
  },
  {
    ticker: "HGLG11",
    name: "CSHG Logística FII",
    sector: "Imobiliário / Galpões Logísticos",
    category: "FII",
    current_price: 146.50,
    change_24h: 0.12,
    dividend_yield: 8.8,
    dividend_12m: 12.89,
    pl: 11.2,
    pvp: 0.96,
    roe: 9.2,
    margem_liquida: 78.5,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 1.5,
    lpa: 14.40,
    vpa: 152.60,
  },
  {
    ticker: "XPML11",
    name: "XP Malls FII",
    sector: "Imobiliário / Shoppings",
    category: "FII",
    current_price: 111.40,
    change_24h: 0.35,
    dividend_yield: 9.4,
    dividend_12m: 10.47,
    pl: 10.8,
    pvp: 0.97,
    roe: 9.8,
    margem_liquida: 82.0,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 1.4,
    lpa: 10.31,
    vpa: 114.84,
  },
  {
    ticker: "KNIP11",
    name: "Kinea Rendimentos Imobiliários FII",
    sector: "Imobiliário / CRIs Papel",
    category: "FII",
    current_price: 94.80,
    change_24h: 0.15,
    dividend_yield: 11.5,
    dividend_12m: 10.90,
    pl: 9.2,
    pvp: 0.98,
    roe: 11.8,
    margem_liquida: 92.0,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 2.0,
    lpa: 10.30,
    vpa: 96.73,
  },
  {
    ticker: "KNCR11",
    name: "Kinea Rendimentos CDI FII",
    sector: "Imobiliário / Papel CDI",
    category: "FII",
    current_price: 102.30,
    change_24h: 0.08,
    dividend_yield: 12.8,
    dividend_12m: 13.09,
    pl: 8.5,
    pvp: 1.01,
    roe: 12.9,
    margem_liquida: 95.0,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 2.2,
    lpa: 12.03,
    vpa: 101.28,
  },
  {
    ticker: "BTLG11",
    name: "BTG Pactual Logística FII",
    sector: "Imobiliário / Galpões Logísticos",
    category: "FII",
    current_price: 101.50,
    change_24h: 0.20,
    dividend_yield: 9.3,
    dividend_12m: 9.43,
    pl: 10.5,
    pvp: 0.99,
    roe: 9.6,
    margem_liquida: 81.0,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 1.6,
    lpa: 9.66,
    vpa: 102.52,
  },
  {
    ticker: "VISC11",
    name: "Vinci Shopping Centers FII",
    sector: "Imobiliário / Shoppings",
    category: "FII",
    current_price: 114.20,
    change_24h: 0.25,
    dividend_yield: 9.1,
    dividend_12m: 10.39,
    pl: 10.2,
    pvp: 0.94,
    roe: 9.4,
    margem_liquida: 80.0,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 1.5,
    lpa: 11.19,
    vpa: 121.48,
  },
];

// GERENCIAMENTO DE ATIVOS FIXADOS PELO USUÁRIO (Armazenados localmente e na nuvem)
export function getCustomB3Assets(): B3Stock[] {
  try {
    const raw = localStorage.getItem("user_custom_b3_assets");
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

export function saveCustomB3Asset(asset: B3Stock): void {
  try {
    const current = getCustomB3Assets().filter((a) => a.ticker.toUpperCase() !== asset.ticker.toUpperCase());
    const updated = [{ ...asset, is_custom: true }, ...current];
    localStorage.setItem("user_custom_b3_assets", JSON.stringify(updated));
    syncCustomB3WithCloud(updated);
  } catch {}
}

export function removeCustomB3Asset(ticker: string): void {
  try {
    const current = getCustomB3Assets().filter((a) => a.ticker.toUpperCase() !== ticker.toUpperCase());
    localStorage.setItem("user_custom_b3_assets", JSON.stringify(current));
    syncCustomB3WithCloud(current);
  } catch {}
}

// Sincronização em nuvem dos ativos customizados com Supabase
export async function syncCustomB3WithCloud(items?: B3Stock[]): Promise<B3Stock[]> {
  try {
    const local = items || getCustomB3Assets();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return local;

    const cloudItems: B3Stock[] = user.user_metadata?.custom_b3_assets || [];

    if (items) {
      // Grava no Supabase
      await supabase.auth.updateUser({
        data: { custom_b3_assets: items },
      });
      return items;
    } else {
      // Carrega / Mescla da nuvem se existir
      if (cloudItems.length > 0 && local.length === 0) {
        localStorage.setItem("user_custom_b3_assets", JSON.stringify(cloudItems));
        return cloudItems;
      }
    }
    return local;
  } catch {
    return items || getCustomB3Assets();
  }
}

// Carrega os ativos da B3 (Catálogo Padrão + Ativos Fixados pelo Usuário) com cálculos instantâneos
export function getB3Assets(): B3Stock[] {
  const customList = getCustomB3Assets();
  const customTickers = new Set(customList.map((c) => c.ticker.toUpperCase()));

  const baseCalculated: B3Stock[] = DEFAULT_B3_ASSETS_DATA.filter(
    (b) => !customTickers.has(b.ticker.toUpperCase())
  ).map((base) => {
    const calc = calculateB3Score({
      category: base.category,
      sector: base.sector,
      current_price: base.current_price,
      dividend_yield: base.dividend_yield,
      dividend_12m: base.dividend_12m,
      pl: base.pl,
      pvp: base.pvp,
      roe: base.roe,
      margem_liquida: base.margem_liquida,
      divida_liquida_ebitda: base.divida_liquida_ebitda,
      liquidez_corrente: base.liquidez_corrente,
      lpa: base.lpa,
      vpa: base.vpa,
    });

    return {
      ...base,
      ...calc,
    };
  });

  return [...customList, ...baseCalculated];
}

// Criação dinâmica de ativo B3 a partir de ticker digitado pelo usuário
export function createDynamicB3Stock(data: {
  ticker: string;
  name: string;
  category: B3Category;
  sector: string;
  current_price: number;
  dividend_yield?: number;
  dividend_12m?: number;
  pl?: number;
  pvp?: number;
  roe?: number;
  lpa?: number;
  vpa?: number;
}): B3Stock {
  const dy = data.dividend_yield || 0;
  const div12m = data.dividend_12m || (data.current_price * dy) / 100;
  const pl = data.pl || 8.0;
  const pvp = data.pvp || 1.0;
  const roe = data.roe || 12.0;
  const lpa = data.lpa || (pl > 0 ? Number((data.current_price / pl).toFixed(2)) : 1.0);
  const vpa = data.vpa || (pvp > 0 ? Number((data.current_price / pvp).toFixed(2)) : data.current_price);

  const calc = calculateB3Score({
    category: data.category,
    sector: data.sector,
    current_price: data.current_price,
    dividend_yield: dy,
    dividend_12m: div12m,
    pl,
    pvp,
    roe,
    margem_liquida: 15.0,
    divida_liquida_ebitda: 1.0,
    liquidez_corrente: 1.5,
    lpa,
    vpa,
  });

  return {
    ticker: data.ticker.toUpperCase().trim(),
    name: data.name.trim() || data.ticker.toUpperCase().trim(),
    sector: data.sector.trim() || (data.category === "FII" ? "Imobiliário" : "Geral B3"),
    category: data.category,
    current_price: data.current_price,
    change_24h: 0,
    dividend_yield: dy,
    dividend_12m: div12m,
    pl,
    pvp,
    roe,
    margem_liquida: 15.0,
    divida_liquida_ebitda: 1.0,
    liquidez_corrente: 1.5,
    lpa,
    vpa,
    is_custom: true,
    ...calc,
  };
}

// Busca Taxa Selic Oficial do Banco Central do Brasil em tempo real
export async function fetchOfficialSelicRate(): Promise<number> {
  try {
    const res = await fetch("https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados/ultimos/1?formato=json");
    if (res.ok) {
      const data = await res.json();
      const val = parseFloat(data[0]?.valor);
      if (!isNaN(val) && val > 0) return val;
    }
  } catch {}
  return 13.75; // Fallback oficial
}
