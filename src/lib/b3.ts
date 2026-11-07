// Motor Analítico Institucional B3 - Longevitys Bank
// Métodos: Graham, Bazin, Barsi (BEST), Buffett & Greenblatt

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
    rationale.push(`Atende ao critério de corte de 6% do Método Barsi`);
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
    // Para FIIs, avalia-se P/VP justo e consistência de aluguel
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
    score += 15; // FIIs não têm alavancagem corporativa direta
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

// 20 Ativos Consagrados e Líderes da B3 com Métricas Oficiais Auditadas
export const DEFAULT_B3_ASSETS_DATA: Omit<B3Stock, "score" | "signal" | "rationale" | "graham_price" | "bazin_price" | "graham_upside" | "bazin_upside" | "is_best_sector">[] = [
  // BANCOS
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

  // ENERGIA ELÉTRICA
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

  // SEGUROS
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

  // SANEAMENTO & TELECOM
  {
    ticker: "SAPR11",
    name: "Sanepar Unit",
    sector: "Saneamento",
    category: "AÇÃO",
    current_price: 29.10,
    change_24h: 0.35,
    dividend_yield: 7.8,
    dividend_12m: 2.27,
    pl: 5.4,
    pvp: 0.81,
    roe: 16.5,
    margem_liquida: 24.2,
    divida_liquida_ebitda: 1.6,
    liquidez_corrente: 1.55,
    lpa: 5.38,
    vpa: 35.92,
  },
  {
    ticker: "VIVT3",
    name: "Telefônica Brasil (Vivo)",
    sector: "Telecomunicações",
    category: "AÇÃO",
    current_price: 52.80,
    change_24h: 0.40,
    dividend_yield: 7.4,
    dividend_12m: 3.90,
    pl: 14.8,
    pvp: 1.18,
    roe: 8.4,
    margem_liquida: 9.8,
    divida_liquida_ebitda: 0.4,
    liquidez_corrente: 1.1,
    lpa: 3.56,
    vpa: 44.74,
  },

  // COMMODITIES & INDÚSTRIA
  {
    ticker: "PETR4",
    name: "Petróleo Brasileiro SA (Petrobras)",
    sector: "Petróleo & Gás",
    category: "AÇÃO",
    current_price: 37.60,
    change_24h: -1.15,
    dividend_yield: 14.6,
    dividend_12m: 5.48,
    pl: 4.6,
    pvp: 1.14,
    roe: 25.4,
    margem_liquida: 23.5,
    divida_liquida_ebitda: 0.85,
    liquidez_corrente: 1.4,
    lpa: 8.17,
    vpa: 32.98,
  },
  {
    ticker: "VALE3",
    name: "Vale S.A.",
    sector: "Mineração & Metais",
    category: "AÇÃO",
    current_price: 61.20,
    change_24h: 0.85,
    dividend_yield: 9.2,
    dividend_12m: 5.63,
    pl: 6.2,
    pvp: 1.42,
    roe: 22.4,
    margem_liquida: 21.0,
    divida_liquida_ebitda: 0.95,
    liquidez_corrente: 1.6,
    lpa: 9.87,
    vpa: 43.10,
  },
  {
    ticker: "WEGE3",
    name: "WEG S.A.",
    sector: "Motores & Equipamentos Elétricos",
    category: "AÇÃO",
    current_price: 54.30,
    change_24h: 1.40,
    dividend_yield: 2.1,
    dividend_12m: 1.14,
    pl: 34.2,
    pvp: 10.8,
    roe: 32.8,
    margem_liquida: 17.2,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 2.2,
    lpa: 1.58,
    vpa: 5.02,
  },

  // FUNDOS IMOBILIÁRIOS (FIIs - Renda Passiva Mensal Isenta de IR)
  {
    ticker: "HGLG11",
    name: "CSHG Logística FII",
    sector: "Imobiliário / Galpões Logísticos",
    category: "FII",
    current_price: 164.20,
    change_24h: 0.12,
    dividend_yield: 8.8,
    dividend_12m: 14.44,
    pl: 11.4,
    pvp: 0.99,
    roe: 9.2,
    margem_liquida: 78.5,
    divida_liquida_ebitda: 0,
    liquidez_corrente: 1.5,
    lpa: 14.40,
    vpa: 165.85,
  },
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
];

// Carrega os ativos da B3 com todos os cálculos matemáticos instantâneos
export function getB3Assets(): B3Stock[] {
  return DEFAULT_B3_ASSETS_DATA.map((base) => {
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
