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
  pros: string[];          // Pontos Fortes / Prós
  cons: string[];          // Pontos de Alerta / Contras / Riscos
  verdict: string;         // Síntese executiva do algoritmo
  is_best_sector: boolean; // Setor Perene (Bancos, Energia, Saneamento, Seguros, Telecom)
  is_custom?: boolean;     // Ativo adicionado pelo usuário
}

// 1. Preço Justo de Benjamin Graham: raiz(22.5 * LPA * VPA)
// Nota: Aplicável a Ações. Para FIIs, o método padrão de mercado é o P/VP e o Preço Teto Bazin.
export function calculateGrahamPrice(lpa: number, vpa: number): number {
  if (lpa <= 0 || vpa <= 0) return 0;
  return Number(Math.sqrt(22.5 * lpa * vpa).toFixed(2));
}

// 2. Preço Teto de Décio Bazin: Dividendo 12M / 0.06 (Garante no mínimo 6% ao ano de DY)
export function calculateBazinPrice(dividend12m: number): number {
  if (dividend12m <= 0) return 0;
  return Number((dividend12m / 0.06).toFixed(2));
}

// 3. Algoritmo Quantitativo de Avaliação Institucional B3 (Ações e FIIs com Prós, Contras e Veredito)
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
  pros: string[];
  cons: string[];
  verdict: string;
  graham_price: number;
  bazin_price: number;
  graham_upside: number;
  bazin_upside: number;
  is_best_sector: boolean;
} {
  const pros: string[] = [];
  const cons: string[] = [];
  let score = 0;

  const isFII = input.category === "FII";
  const graham = isFII ? 0 : calculateGrahamPrice(input.lpa, input.vpa);
  const bazin = calculateBazinPrice(input.dividend_12m);

  const grahamUpside =
    !isFII && input.current_price > 0 && graham > 0
      ? Number((((graham - input.current_price) / input.current_price) * 100).toFixed(1))
      : 0;

  const bazinUpside =
    input.current_price > 0 && bazin > 0
      ? Number((((bazin - input.current_price) / input.current_price) * 100).toFixed(1))
      : 0;

  const BEST_SECTORS = [
    "Bancos",
    "Financeiro / Bancos",
    "Financeiro / Holdings",
    "Energia Elétrica",
    "Saneamento",
    "Seguros",
    "Telecomunicações",
    "Imobiliário",
  ];
  const isBest = BEST_SECTORS.some((s) => input.sector.toLowerCase().includes(s.toLowerCase()));

  // ==========================================
  // LÓGICA ESPECÍFICA PARA FUNDOS IMOBILIÁRIOS (FIIS)
  // ==========================================
  if (isFII) {
    // 1. DIVIDENDOS E RENDA PASSIVA MENSAL (0 a 40 pontos)
    if (input.dividend_yield >= 11.5) {
      score += 40;
      pros.push(`Dividend Yield extraordinário (${input.dividend_yield.toFixed(1)}% a.a.): remuneração mensal isenta de Imposto de Renda que supera a Selic.`);
    } else if (input.dividend_yield >= 9.0) {
      score += 32;
      pros.push(`Excelente fluxo de rendimentos (${input.dividend_yield.toFixed(1)}% a.a.), rentabilidade líquida consistente.`);
    } else if (input.dividend_yield >= 6.0) {
      score += 22;
      pros.push(`Rendimento atende com folga ao piso de 6% do Método Bazin para proventos recorrentes.`);
    } else {
      score += 10;
      cons.push(`Dividend Yield moderado/baixo para FII (${input.dividend_yield.toFixed(1)}% a.a.), pagando abaixo da média dos fundos pares.`);
    }

    // 2. PREÇO SOBRE VALOR PATRIMONIAL (P/VP) (0 a 35 pontos)
    if (input.pvp >= 0.85 && input.pvp <= 1.03) {
      score += 35;
      pros.push(`P/VP justo e equilibrado (${input.pvp.toFixed(2)}x): cotação fiel ao valor real de mercado dos imóveis/títulos da carteira.`);
    } else if (input.pvp < 0.85) {
      score += 30;
      pros.push(`Fundo negociando com forte desconto patrimonial (P/VP ${input.pvp.toFixed(2)}x, cerca de ${((1 - input.pvp) * 100).toFixed(0)}% abaixo do valor patrimonial).`);
    } else if (input.pvp <= 1.10) {
      score += 20;
      cons.push(`Cotação com leve ágio sobre o patrimônio líquido (P/VP ${input.pvp.toFixed(2)}x).`);
    } else {
      score += 8;
      cons.push(`Ágio excessivo sobre patrimônio (P/VP ${input.pvp.toFixed(2)}x): investidor está pagando caro além do valor físico dos imóveis.`);
    }

    // 3. PREÇO TETO BAZIN & MARGEM (0 a 15 pontos)
    if (bazin > 0 && input.current_price <= bazin) {
      score += 15;
      pros.push(`Negocia abaixo do Preço Teto Bazin (R$ ${bazin.toFixed(2)}), com margem de segurança de +${bazinUpside}% para proventos.`);
    } else if (bazin > 0) {
      cons.push(`Cotação acima do Preço Teto Bazin (R$ ${bazin.toFixed(2)}): retorno de dividendos menor do que o desejável.`);
    }

    // 4. SETOR E LIQUIDEZ (0 a 10 pontos)
    score += 10;
    if (input.sector.toLowerCase().includes("papel") || input.sector.toLowerCase().includes("cri")) {
      pros.push(`Carteira concentrada em títulos de crédito imobiliário (CRIs), com correlação direta a CDI/IPCA.`);
      cons.push(`Risco de crédito atrelado aos emissores dos CRIs e à oscilação da inflação/juros.`);
    } else if (input.sector.toLowerCase().includes("shopping") || input.sector.toLowerCase().includes("galp")) {
      pros.push(`Ativos reais de tijolo com contratos de locação atípicos e proteção contra a inflação.`);
      cons.push(`Exposição ao risco de vacância física/financeira e custos operacionais de condomínio.`);
    }

    score = Math.min(100, Math.max(0, Math.round(score)));

    let signal: "FORTE COMPRA" | "COMPRA MODERADA" | "NEUTRO" | "ALTO RISCO" = "NEUTRO";
    let verdict = "";

    if (score >= 80) {
      signal = "FORTE COMPRA";
      verdict = `Fundo Imobiliário em excelente ponto de entrada. Entrega proventos mensais isentos elevados (DY ${input.dividend_yield.toFixed(1)}%), cotação alinhada ao patrimônio líquido (P/VP ${input.pvp.toFixed(2)}x) e margem atrativa perante o Preço Teto Bazin.`;
    } else if (score >= 65) {
      signal = "COMPRA MODERADA";
      verdict = `Bom Fundo Imobiliário para geração de renda, negociando próximo ao valor justo. Recomendado para aportes graduais e reinvestimento de rendimentos.`;
    } else if (score < 45) {
      signal = "ALTO RISCO";
      verdict = `Alerta de Preço em FII: O fundo está negociando com ágio elevado ou entregando dividendos comprimidos perante a taxa de juros básica da economia.`;
    } else {
      signal = "NEUTRO";
      verdict = `FII em patamar neutro de valor. Avalie o perfil de risco da carteira antes de alocar fatias relevantes do patrimônio.`;
    }

    return {
      score,
      signal,
      rationale: [...pros, ...cons],
      pros,
      cons,
      verdict,
      graham_price: 0, // FII não usa Graham
      bazin_price: bazin,
      graham_upside: 0,
      bazin_upside: bazinUpside,
      is_best_sector: true,
    };
  }

  // ==========================================
  // LÓGICA INSTITUCIONAL PARA AÇÕES DA B3
  // ==========================================
  // --- PILAR 1: DIVIDENDOS & PROVENTOS (0 a 30 pontos) ---
  if (input.dividend_yield >= 10) {
    score += 30;
    pros.push(`Dividend Yield extraordinário (${input.dividend_yield.toFixed(1)}% a.a.), remunerando acima da média da renda fixa.`);
  } else if (input.dividend_yield >= 7.5) {
    score += 26;
    pros.push(`Forte retorno em dividendos (${input.dividend_yield.toFixed(1)}% a.a.), superando a inflação e gerando fluxo de caixa.`);
  } else if (input.dividend_yield >= 6.0) {
    score += 20;
    pros.push(`Atende ao critério clássico de 6% do Método Décio Bazin.`);
  } else if (input.dividend_yield >= 4.0) {
    score += 10;
    cons.push(`Dividend Yield moderado (${input.dividend_yield.toFixed(1)}% a.a.), pagando abaixo da taxa Selic atual.`);
  } else {
    cons.push(`Dividend Yield baixo (${input.dividend_yield.toFixed(1)}% a.a.): proventos insuficientes para investidores focados em renda passiva.`);
  }

  // --- PILAR 2: PREÇO & MARGEM DE SEGURANÇA (0 a 25 pontos) ---
  // Avaliação Graham
  if (graham > 0 && input.current_price <= graham) {
    score += 10;
    pros.push(`Negocia com ${Math.abs(grahamUpside)}% de desconto sobre o Preço Justo de Graham (R$ ${graham.toFixed(2)}).`);
  } else if (graham > 0) {
    cons.push(`Sem margem de segurança de Graham: cotação atual (R$ ${input.current_price.toFixed(2)}) está acima do Preço Justo (R$ ${graham.toFixed(2)}).`);
  }

  // Avaliação Bazin
  if (bazin > 0 && input.current_price <= bazin) {
    score += 10;
    pros.push(`Abaixo do Preço Teto Bazin (R$ ${bazin.toFixed(2)}), garantindo retorno de dividendos favorável.`);
  } else if (bazin > 0) {
    cons.push(`Cotação esticada acima do Preço Teto Bazin (R$ ${bazin.toFixed(2)}): o investidor está pagando caro pelo fluxo de proventos recebido.`);
  }

  // Múltiplo P/L
  if (input.pl > 0 && input.pl <= 8) {
    score += 5;
    pros.push(`Múltiplo P/L atrativo (${input.pl.toFixed(1)}x lucros), sinalizando potencial barganha.`);
  } else if (input.pl > 14) {
    cons.push(`Múltiplo P/L elevado (${input.pl.toFixed(1)}x lucros): a ação já embute expectativa de alto crescimento futuro.`);
  } else if (input.pl < 0) {
    cons.push(`Empresa operando no prejuízo contábil recente (P/L negativo).`);
  }

  // --- PILAR 3: RENTABILIDADE & RETORNO PATRIMONIAL (0 a 25 pontos) ---
  if (input.roe >= 20) {
    score += 15;
    pros.push(`Rentabilidade sobre o Patrimônio excepcional (ROE ${input.roe.toFixed(1)}%), excelente geração de valor.`);
  } else if (input.roe >= 14) {
    score += 10;
    pros.push(`ROE saudável e consistente (${input.roe.toFixed(1)}%).`);
  } else if (input.roe > 0) {
    score += 5;
    cons.push(`ROE modesto (${input.roe.toFixed(1)}%), gerando retorno próximo ao custo de capital.`);
  } else {
    cons.push(`ROE negativo: consumo de patrimônio líquido.`);
  }

  if (input.margem_liquida >= 20) {
    score += 10;
    pros.push(`Margem líquida de alta rentabilidade (${input.margem_liquida.toFixed(1)}%).`);
  } else if (input.margem_liquida >= 10) {
    score += 6;
    pros.push(`Margem líquida saudável (${input.margem_liquida.toFixed(1)}%).`);
  } else {
    cons.push(`Margem líquida apertada (${input.margem_liquida.toFixed(1)}%), vulnerável a aumento de custos.`);
  }

  if (input.pvp > 2.0) {
    cons.push(`Ágio patrimonial elevado (P/VP ${input.pvp.toFixed(2)}x): o mercado está cobrando mais que o dobro do patrimônio líquido da empresa.`);
  }

  // --- PILAR 4: SAÚDE FINANCEIRA & RISCO DE DÍVIDA (0 a 20 pontos) ---
  if (input.divida_liquida_ebitda <= 1.5 && input.divida_liquida_ebitda >= 0) {
    score += 15;
    pros.push(`Endividamento baixo e seguro (Dívida/EBITDA de ${input.divida_liquida_ebitda.toFixed(1)}x), proteção em cenários de juros altos.`);
  } else if (input.divida_liquida_ebitda <= 2.5) {
    score += 10;
    pros.push(`Alavancagem moderada dentro dos limites de prudência.`);
  } else if (input.divida_liquida_ebitda > 3.5) {
    score = Math.max(0, score - 15);
    cons.push(`Alerta de Alavancagem: Dívida líquida muito elevada (${input.divida_liquida_ebitda.toFixed(1)}x EBITDA), gerando despesas financeiras pesadas.`);
  }

  if (input.liquidez_corrente >= 1.3) {
    score += 5;
    pros.push(`Liquidez corrente segura (${input.liquidez_corrente.toFixed(2)}x), folga para cumprir compromissos de curto prazo.`);
  } else {
    cons.push(`Liquidez de curto prazo justa (${input.liquidez_corrente.toFixed(2)}x).`);
  }

  // --- SETOR PERENE BEST ---
  if (isBest) {
    score = Math.min(100, score + 5);
    pros.push(`Pertence aos Setores Perenes (Estratégia BEST de Luiz Barsi), serviços essenciais com demanda resiliente em qualquer crise.`);
  } else {
    cons.push(`Setor cíclico ou com concorrência acirrada (fora dos setores perenes BEST).`);
  }

  score = Math.min(100, Math.max(0, Math.round(score)));

  let signal: "FORTE COMPRA" | "COMPRA MODERADA" | "NEUTRO" | "ALTO RISCO" = "NEUTRO";
  let verdict = "";

  if (score >= 80) {
    signal = "FORTE COMPRA";
    verdict = `Excelente oportunidade de compra em valor e dividendos. O ativo preenche com folga os critérios de Benjamin Graham e Décio Bazin, oferecendo margem de segurança atrativa e solidez financeira.`;
  } else if (score >= 65) {
    signal = "COMPRA MODERADA";
    verdict = `Empresa sólida e com fundamentos aprovados, porém com margem de segurança moderada ou preço próximo ao teto justo. Recomendada com compras fracionadas.`;
  } else if (score < 45) {
    signal = "ALTO RISCO";
    verdict = `Alerta de Risco Fundamentalista: A ação está cara perante os lucros/patrimônio (acima do Preço Justo de Graham) e/ou entrega dividendos baixos perante o corte de Décio Bazin (ficando acima do Preço Teto). Não oferece margem de segurança para o investidor de longo prazo no preço atual.`;
  } else {
    signal = "NEUTRO";
    verdict = `Ativo em patamar de preço neutro. Os pontos positivos equilibram os riscos, sem desconto evidente que justifique aporte agressivo no momento.`;
  }

  return {
    score,
    signal,
    rationale: [...pros, ...cons],
    pros,
    cons,
    verdict,
    graham_price: graham,
    bazin_price: bazin,
    graham_upside: grahamUpside,
    bazin_upside: bazinUpside,
    is_best_sector: isBest,
  };
}

// 1. LISTA INICIAL DE ATIVOS PADRÃO (OS 20 PILARES DA B3)
export const INITIAL_B3_ASSETS: Omit<B3Stock, "score" | "signal" | "rationale" | "pros" | "cons" | "verdict" | "graham_price" | "bazin_price" | "graham_upside" | "bazin_upside" | "is_best_sector">[] = [
  { ticker: "BBAS3", name: "Banco do Brasil S.A.", sector: "Financeiro / Bancos", category: "AÇÃO", current_price: 27.80, change_24h: 0.72, dividend_yield: 10.4, dividend_12m: 2.89, pl: 4.1, pvp: 0.78, roe: 21.2, margem_liquida: 14.8, divida_liquida_ebitda: 0, liquidez_corrente: 1.2, lpa: 6.78, vpa: 35.64 },
  { ticker: "ITUB4", name: "Itaú Unibanco Holding PN", sector: "Financeiro / Bancos", category: "AÇÃO", current_price: 35.20, change_24h: 0.45, dividend_yield: 8.6, dividend_12m: 3.02, pl: 8.2, pvp: 1.62, roe: 21.8, margem_liquida: 22.4, divida_liquida_ebitda: 0, liquidez_corrente: 1.3, lpa: 4.29, vpa: 21.72 },
  { ticker: "BBDC4", name: "Banco Bradesco PN", sector: "Financeiro / Bancos", category: "AÇÃO", current_price: 14.65, change_24h: -0.34, dividend_yield: 6.8, dividend_12m: 0.99, pl: 9.8, pvp: 0.92, roe: 11.4, margem_liquida: 12.1, divida_liquida_ebitda: 0, liquidez_corrente: 1.2, lpa: 1.49, vpa: 15.92 },
  { ticker: "SANB11", name: "Banco Santander Brasil Unit", sector: "Financeiro / Bancos", category: "AÇÃO", current_price: 28.90, change_24h: 0.15, dividend_yield: 7.2, dividend_12m: 2.08, pl: 9.1, pvp: 1.18, roe: 14.6, margem_liquida: 16.5, divida_liquida_ebitda: 0, liquidez_corrente: 1.15, lpa: 3.17, vpa: 24.49 },
  { ticker: "TAEE11", name: "Taesa Transmissora Aliança Unit", sector: "Energia Elétrica", category: "AÇÃO", current_price: 34.60, change_24h: 0.28, dividend_yield: 10.8, dividend_12m: 3.73, pl: 9.4, pvp: 1.68, roe: 18.4, margem_liquida: 38.6, divida_liquida_ebitda: 3.1, liquidez_corrente: 1.85, lpa: 3.68, vpa: 20.59 },
  { ticker: "CPLE6", name: "Copel Energia PNB", sector: "Energia Elétrica", category: "AÇÃO", current_price: 9.85, change_24h: 1.12, dividend_yield: 8.2, dividend_12m: 0.81, pl: 7.8, pvp: 1.12, roe: 15.6, margem_liquida: 19.4, divida_liquida_ebitda: 2.1, liquidez_corrente: 1.45, lpa: 1.26, vpa: 8.79 },
  { ticker: "EGIE3", name: "Engie Brasil Energia", sector: "Energia Elétrica", category: "AÇÃO", current_price: 43.10, change_24h: -0.22, dividend_yield: 7.6, dividend_12m: 3.27, pl: 10.2, pvp: 2.85, roe: 28.5, margem_liquida: 29.8, divida_liquida_ebitda: 2.3, liquidez_corrente: 1.65, lpa: 4.22, vpa: 15.12 },
  { ticker: "TRPL4", name: "ISA CTEEP Transmissão Paulista PN", sector: "Energia Elétrica", category: "AÇÃO", current_price: 25.40, change_24h: 0.55, dividend_yield: 9.5, dividend_12m: 2.41, pl: 6.9, pvp: 0.98, roe: 16.2, margem_liquida: 42.1, divida_liquida_ebitda: 2.4, liquidez_corrente: 2.1, lpa: 3.68, vpa: 25.91 },
  { ticker: "CXSE3", name: "Caixa Seguridade Participações", sector: "Seguros", category: "AÇÃO", current_price: 15.10, change_24h: 0.65, dividend_yield: 8.9, dividend_12m: 1.34, pl: 11.2, pvp: 3.42, roe: 48.2, margem_liquida: 72.4, divida_liquida_ebitda: 0, liquidez_corrente: 2.4, lpa: 1.35, vpa: 4.41 },
  { ticker: "BBSE3", name: "BB Seguridade Participações", sector: "Seguros", category: "AÇÃO", current_price: 36.40, change_24h: -0.10, dividend_yield: 9.8, dividend_12m: 3.56, pl: 8.8, pvp: 6.12, roe: 74.5, margem_liquida: 68.2, divida_liquida_ebitda: 0, liquidez_corrente: 1.9, lpa: 4.13, vpa: 5.94 },
  { ticker: "SAPR11", name: "Sanepar Cia de Saneamento do Paraná Unit", sector: "Saneamento", category: "AÇÃO", current_price: 29.10, change_24h: 0.40, dividend_yield: 7.8, dividend_12m: 2.27, pl: 5.8, pvp: 0.85, roe: 16.4, margem_liquida: 24.6, divida_liquida_ebitda: 1.6, liquidez_corrente: 1.6, lpa: 5.01, vpa: 34.23 },
  { ticker: "VIVT3", name: "Telefônica Brasil (Vivo)", sector: "Telecomunicações", category: "AÇÃO", current_price: 53.80, change_24h: 0.18, dividend_yield: 7.4, dividend_12m: 3.98, pl: 15.8, pvp: 1.25, roe: 8.6, margem_liquida: 10.4, divida_liquida_ebitda: 0.6, liquidez_corrente: 1.1, lpa: 3.40, vpa: 43.04 },
  { ticker: "PETR4", name: "Petrobras Petróleo Brasileiro PN", sector: "Petróleo & Gás", category: "AÇÃO", current_price: 36.50, change_24h: -0.45, dividend_yield: 14.8, dividend_12m: 5.40, pl: 4.2, pvp: 1.18, roe: 28.6, margem_liquida: 22.8, divida_liquida_ebitda: 0.9, liquidez_corrente: 1.45, lpa: 8.69, vpa: 30.93 },
  { ticker: "VALE3", name: "Vale Mineração S.A.", sector: "Mineração & Siderurgia", category: "AÇÃO", current_price: 58.20, change_24h: 0.85, dividend_yield: 9.8, dividend_12m: 5.70, pl: 6.4, pvp: 1.28, roe: 19.8, margem_liquida: 24.2, divida_liquida_ebitda: 0.7, liquidez_corrente: 1.55, lpa: 9.09, vpa: 45.46 },
  { ticker: "WEGE3", name: "WEG Motores Elétricos S.A.", sector: "Bens Industriais", category: "AÇÃO", current_price: 48.20, change_24h: 1.35, dividend_yield: 2.4, dividend_12m: 1.15, pl: 32.5, pvp: 8.85, roe: 31.4, margem_liquida: 18.2, divida_liquida_ebitda: -0.2, liquidez_corrente: 2.3, lpa: 1.48, vpa: 5.44 },
  { ticker: "MXRF11", name: "Maxi Renda FII Papel", sector: "Imobiliário / Títulos & Papel", category: "FII", current_price: 10.15, change_24h: -0.10, dividend_yield: 12.2, dividend_12m: 1.23, pl: 8.9, pvp: 1.02, roe: 12.5, margem_liquida: 88.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.8, lpa: 1.14, vpa: 9.95 },
  { ticker: "HGLG11", name: "CSHG Logística FII Galpões", sector: "Imobiliário / Galpões Logísticos", category: "FII", current_price: 146.50, change_24h: 0.12, dividend_yield: 8.8, dividend_12m: 12.89, pl: 11.2, pvp: 0.96, roe: 9.2, margem_liquida: 78.5, divida_liquida_ebitda: 0, liquidez_corrente: 1.5, lpa: 14.40, vpa: 152.60 },
  { ticker: "XPML11", name: "XP Malls FII Shoppings", sector: "Imobiliário / Shoppings", category: "FII", current_price: 111.40, change_24h: 0.35, dividend_yield: 9.4, dividend_12m: 10.47, pl: 10.8, pvp: 0.97, roe: 9.8, margem_liquida: 82.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.4, lpa: 10.31, vpa: 114.84 },
  { ticker: "KNIP11", name: "Kinea Rendimentos Imobiliários FII CRIs", sector: "Imobiliário / CRIs Papel", category: "FII", current_price: 94.80, change_24h: 0.15, dividend_yield: 11.5, dividend_12m: 10.90, pl: 9.2, pvp: 0.98, roe: 11.8, margem_liquida: 92.0, divida_liquida_ebitda: 0, liquidez_corrente: 2.0, lpa: 10.30, vpa: 96.73 },
  { ticker: "BTLG11", name: "BTG Pactual Logística FII", sector: "Imobiliário / Galpões Logísticos", category: "FII", current_price: 101.50, change_24h: 0.20, dividend_yield: 9.3, dividend_12m: 9.43, pl: 10.5, pvp: 0.99, roe: 9.6, margem_liquida: 81.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.6, lpa: 9.66, vpa: 102.52 },
];

// 2. UNIVERSO TOTAL DA BOLSA B3 PARA A LUPA DE BUSCA
export const B3_UNIVERSE_DIRECTORY: Omit<B3Stock, "score" | "signal" | "rationale" | "pros" | "cons" | "verdict" | "graham_price" | "bazin_price" | "graham_upside" | "bazin_upside" | "is_best_sector">[] = [
  ...INITIAL_B3_ASSETS,

  // --- AÇÕES DO NUBANK E B3 ---
  { ticker: "SMFT3", name: "Smart Fit Escola de Ginástica e Dança", sector: "Consumo Cíclico / Academias", category: "AÇÃO", current_price: 22.80, change_24h: 0.40, dividend_yield: 3.5, dividend_12m: 0.80, pl: 14.8, pvp: 2.30, roe: 16.5, margem_liquida: 12.0, divida_liquida_ebitda: 1.4, liquidez_corrente: 1.5, lpa: 1.54, vpa: 9.91 },
  { ticker: "CMIG3", name: "Cemig Cia Energética de Minas Gerais ON", sector: "Energia Elétrica", category: "AÇÃO", current_price: 14.10, change_24h: 0.30, dividend_yield: 9.8, dividend_12m: 1.38, pl: 7.6, pvp: 1.42, roe: 19.8, margem_liquida: 16.2, divida_liquida_ebitda: 1.3, liquidez_corrente: 1.35, lpa: 1.85, vpa: 9.90 },
  { ticker: "CMIG4", name: "Cemig Cia Energética de Minas Gerais PN", sector: "Energia Elétrica", category: "AÇÃO", current_price: 10.40, change_24h: 0.48, dividend_yield: 11.2, dividend_12m: 1.16, pl: 5.6, pvp: 1.05, roe: 19.8, margem_liquida: 16.2, divida_liquida_ebitda: 1.3, liquidez_corrente: 1.35, lpa: 1.85, vpa: 9.90 },
  { ticker: "ITSA4", name: "Itaúsa Holding PN", sector: "Financeiro / Holdings", category: "AÇÃO", current_price: 10.45, change_24h: 0.38, dividend_yield: 8.9, dividend_12m: 0.93, pl: 6.8, pvp: 1.15, roe: 18.2, margem_liquida: 95.0, divida_liquida_ebitda: 0.2, liquidez_corrente: 1.5, lpa: 1.54, vpa: 9.08 },
  { ticker: "ITSA3", name: "Itaúsa Holding ON", sector: "Financeiro / Holdings", category: "AÇÃO", current_price: 10.70, change_24h: 0.20, dividend_yield: 8.5, dividend_12m: 0.91, pl: 7.0, pvp: 1.18, roe: 18.2, margem_liquida: 95.0, divida_liquida_ebitda: 0.2, liquidez_corrente: 1.5, lpa: 1.54, vpa: 9.08 },
  { ticker: "KLBN11", name: "Klabin S.A. Unit", sector: "Papel & Celulose", category: "AÇÃO", current_price: 17.60, change_24h: -0.62, dividend_yield: 7.5, dividend_12m: 1.32, pl: 8.9, pvp: 1.85, roe: 22.0, margem_liquida: 16.5, divida_liquida_ebitda: 3.2, liquidez_corrente: 2.4, lpa: 1.97, vpa: 9.51 },
  { ticker: "KLBN4", name: "Klabin S.A. PN", sector: "Papel & Celulose", category: "AÇÃO", current_price: 3.52, change_24h: -0.50, dividend_yield: 7.6, dividend_12m: 0.27, pl: 8.9, pvp: 1.85, roe: 22.0, margem_liquida: 16.5, divida_liquida_ebitda: 3.2, liquidez_corrente: 2.4, lpa: 0.39, vpa: 1.90 },
  { ticker: "KLBN3", name: "Klabin S.A. ON", sector: "Papel & Celulose", category: "AÇÃO", current_price: 3.50, change_24h: -0.40, dividend_yield: 7.5, dividend_12m: 0.26, pl: 8.8, pvp: 1.84, roe: 22.0, margem_liquida: 16.5, divida_liquida_ebitda: 3.2, liquidez_corrente: 2.4, lpa: 0.39, vpa: 1.90 },
  { ticker: "PRIO3", name: "PRIO (PetroRio) Petróleo S.A.", sector: "Petróleo & Gás", category: "AÇÃO", current_price: 60.50, change_24h: 1.15, dividend_yield: 1.5, dividend_12m: 0.90, pl: 7.8, pvp: 1.85, roe: 29.5, margem_liquida: 45.0, divida_liquida_ebitda: 0.8, liquidez_corrente: 1.9, lpa: 7.75, vpa: 32.70 },
  { ticker: "PETR3", name: "Petrobras Petróleo Brasileiro ON", sector: "Petróleo & Gás", category: "AÇÃO", current_price: 39.80, change_24h: -0.30, dividend_yield: 14.5, dividend_12m: 5.77, pl: 4.5, pvp: 1.28, roe: 28.6, margem_liquida: 22.8, divida_liquida_ebitda: 0.9, liquidez_corrente: 1.45, lpa: 8.69, vpa: 30.93 },
  { ticker: "PETZ3", name: "Petz Centro Veterinário e Pet Shop", sector: "Varejo / Pet", category: "AÇÃO", current_price: 4.15, change_24h: 0.25, dividend_yield: 1.8, dividend_12m: 0.07, pl: 18.5, pvp: 0.95, roe: 5.2, margem_liquida: 2.1, divida_liquida_ebitda: 0.8, liquidez_corrente: 1.9, lpa: 0.22, vpa: 4.36 },
  { ticker: "CSAN3", name: "Cosan S.A. Açúcar & Álcool", sector: "Agronegócio & Energia", category: "AÇÃO", current_price: 11.80, change_24h: -0.90, dividend_yield: 4.5, dividend_12m: 0.53, pl: 8.5, pvp: 1.10, roe: 12.0, margem_liquida: 7.5, divida_liquida_ebitda: 3.4, liquidez_corrente: 1.3, lpa: 1.38, vpa: 10.72 },
  { ticker: "GGBR4", name: "Gerdau S.A. Siderurgia PN", sector: "Mineração & Siderurgia", category: "AÇÃO", current_price: 24.15, change_24h: 0.50, dividend_yield: 7.2, dividend_12m: 1.74, pl: 7.1, pvp: 0.95, roe: 14.5, margem_liquida: 11.2, divida_liquida_ebitda: 0.5, liquidez_corrente: 2.2, lpa: 3.40, vpa: 25.42 },
  { ticker: "GOAU4", name: "Metalúrgica Gerdau PN", sector: "Mineração & Siderurgia", category: "AÇÃO", current_price: 10.90, change_24h: 0.40, dividend_yield: 8.8, dividend_12m: 0.96, pl: 6.2, pvp: 0.82, roe: 14.0, margem_liquida: 11.0, divida_liquida_ebitda: 0.6, liquidez_corrente: 2.1, lpa: 1.75, vpa: 13.29 },
  { ticker: "CSNA3", name: "CSN Companhia Siderúrgica Nacional", sector: "Mineração & Siderurgia", category: "AÇÃO", current_price: 11.40, change_24h: -0.60, dividend_yield: 7.5, dividend_12m: 0.85, pl: 6.8, pvp: 0.85, roe: 12.8, margem_liquida: 8.5, divida_liquida_ebitda: 2.8, liquidez_corrente: 1.5, lpa: 1.67, vpa: 13.41 },
  { ticker: "USIM5", name: "Usiminas Usinas Siderúrgicas de MG PNA", sector: "Mineração & Siderurgia", category: "AÇÃO", current_price: 6.20, change_24h: -0.40, dividend_yield: 4.2, dividend_12m: 0.26, pl: 8.2, pvp: 0.35, roe: 4.5, margem_liquida: 3.2, divida_liquida_ebitda: 0.4, liquidez_corrente: 2.3, lpa: 0.75, vpa: 17.71 },
  { ticker: "SUZB3", name: "Suzano Papel e Celulose S.A.", sector: "Papel & Celulose", category: "AÇÃO", current_price: 56.40, change_24h: 0.75, dividend_yield: 3.8, dividend_12m: 2.14, pl: 9.4, pvp: 1.65, roe: 18.5, margem_liquida: 15.0, divida_liquida_ebitda: 3.1, liquidez_corrente: 2.1, lpa: 6.00, vpa: 34.18 },
  { ticker: "ABEV3", name: "Ambev Cia de Bebidas das Américas", sector: "Alimentos & Bebidas", category: "AÇÃO", current_price: 11.95, change_24h: 0.20, dividend_yield: 6.3, dividend_12m: 0.75, pl: 12.8, pvp: 1.95, roe: 15.8, margem_liquida: 18.0, divida_liquida_ebitda: -0.1, liquidez_corrente: 1.25, lpa: 0.93, vpa: 6.12 },
  { ticker: "JBSS3", name: "JBS Carnes e Alimentos S.A.", sector: "Alimentos & Proteína", category: "AÇÃO", current_price: 36.40, change_24h: 0.60, dividend_yield: 7.5, dividend_12m: 2.73, pl: 8.2, pvp: 1.45, roe: 18.0, margem_liquida: 3.5, divida_liquida_ebitda: 2.5, liquidez_corrente: 1.6, lpa: 4.43, vpa: 25.10 },
  { ticker: "BRFS3", name: "BRF Brasil Foods S.A.", sector: "Alimentos", category: "AÇÃO", current_price: 24.80, change_24h: 0.40, dividend_yield: 2.5, dividend_12m: 0.62, pl: 11.5, pvp: 2.10, roe: 19.0, margem_liquida: 4.5, divida_liquida_ebitda: 1.8, liquidez_corrente: 1.7, lpa: 2.15, vpa: 11.80 },
  { ticker: "BEEF3", name: "Minerva Foods Frigorífico S.A.", sector: "Alimentos & Proteína", category: "AÇÃO", current_price: 6.85, change_24h: -0.20, dividend_yield: 8.2, dividend_12m: 0.56, pl: 7.4, pvp: 1.55, roe: 21.0, margem_liquida: 2.5, divida_liquida_ebitda: 3.1, liquidez_corrente: 1.4, lpa: 0.92, vpa: 4.41 },
  { ticker: "MGLU3", name: "Magazine Luiza Varejo", sector: "Varejo", category: "AÇÃO", current_price: 5.60, change_24h: -1.40, dividend_yield: 0, dividend_12m: 0, pl: -15.0, pvp: 0.85, roe: -4.5, margem_liquida: -1.2, divida_liquida_ebitda: 2.8, liquidez_corrente: 1.4, lpa: -0.37, vpa: 6.58 },
  { ticker: "LREN3", name: "Lojas Renner Moda e Varejo", sector: "Varejo", category: "AÇÃO", current_price: 16.80, change_24h: 0.45, dividend_yield: 4.8, dividend_12m: 0.80, pl: 14.5, pvp: 1.45, roe: 10.5, margem_liquida: 8.2, divida_liquida_ebitda: 1.1, liquidez_corrente: 1.6, lpa: 1.15, vpa: 11.58 },
  { ticker: "ASAI3", name: "Assaí Atacadista", sector: "Varejo / Atacarejo", category: "AÇÃO", current_price: 7.20, change_24h: -0.80, dividend_yield: 3.2, dividend_12m: 0.23, pl: 10.8, pvp: 1.95, roe: 18.5, margem_liquida: 1.8, divida_liquida_ebitda: 3.5, liquidez_corrente: 1.1, lpa: 0.66, vpa: 3.69 },
  { ticker: "CRFB3", name: "Carrefour Brasil Varejo", sector: "Varejo / Alimentos", category: "AÇÃO", current_price: 7.80, change_24h: -0.50, dividend_yield: 3.4, dividend_12m: 0.27, pl: 11.2, pvp: 0.85, roe: 7.8, margem_liquida: 1.2, divida_liquida_ebitda: 2.6, liquidez_corrente: 1.2, lpa: 0.70, vpa: 9.17 },
  { ticker: "RENT3", name: "Localiza Rent a Car Locadora", sector: "Locação de Veículos", category: "AÇÃO", current_price: 41.50, change_24h: 0.30, dividend_yield: 3.9, dividend_12m: 1.62, pl: 15.2, pvp: 1.75, roe: 12.0, margem_liquida: 7.8, divida_liquida_ebitda: 3.2, liquidez_corrente: 1.5, lpa: 2.73, vpa: 23.71 },
  { ticker: "EMBR3", name: "Embraer Aviação S.A.", sector: "Bens Industriais / Aviação", category: "AÇÃO", current_price: 52.80, change_24h: 2.10, dividend_yield: 1.8, dividend_12m: 0.95, pl: 22.5, pvp: 2.45, roe: 11.5, margem_liquida: 5.2, divida_liquida_ebitda: 1.4, liquidez_corrente: 1.8, lpa: 2.34, vpa: 21.55 },
  { ticker: "POMO4", name: "Marcopolo Ônibus PN", sector: "Bens Industriais / Transporte", category: "AÇÃO", current_price: 7.45, change_24h: 0.65, dividend_yield: 7.2, dividend_12m: 0.54, pl: 7.8, pvp: 1.85, roe: 24.5, margem_liquida: 9.8, divida_liquida_ebitda: 0.7, liquidez_corrente: 1.9, lpa: 0.95, vpa: 4.02 },
  { ticker: "KEPL3", name: "Kepler Weber Armazenagem e Silos", sector: "Bens Industriais / Agronegócio", category: "AÇÃO", current_price: 10.20, change_24h: 0.30, dividend_yield: 9.5, dividend_12m: 0.97, pl: 6.8, pvp: 2.10, roe: 31.0, margem_liquida: 16.5, divida_liquida_ebitda: -0.3, liquidez_corrente: 2.5, lpa: 1.50, vpa: 4.85 },
  { ticker: "TUPY3", name: "Tupy Metalúrgica", sector: "Bens Industriais / Autopeças", category: "AÇÃO", current_price: 21.80, change_24h: 0.10, dividend_yield: 5.8, dividend_12m: 1.26, pl: 8.5, pvp: 1.05, roe: 12.8, margem_liquida: 5.4, divida_liquida_ebitda: 2.1, liquidez_corrente: 1.7, lpa: 2.56, vpa: 20.76 },
  { ticker: "ALUP11", name: "Alupar Investimento Unit", sector: "Energia Elétrica", category: "AÇÃO", current_price: 31.20, change_24h: 0.32, dividend_yield: 7.4, dividend_12m: 2.31, pl: 8.5, pvp: 1.25, roe: 14.8, margem_liquida: 25.0, divida_liquida_ebitda: 2.9, liquidez_corrente: 2.0, lpa: 3.67, vpa: 24.96 },
  { ticker: "EQTL3", name: "Equatorial Energia", sector: "Energia Elétrica", category: "AÇÃO", current_price: 32.50, change_24h: -0.15, dividend_yield: 4.8, dividend_12m: 1.56, pl: 12.4, pvp: 1.75, roe: 16.0, margem_liquida: 12.0, divida_liquida_ebitda: 3.2, liquidez_corrente: 1.4, lpa: 2.62, vpa: 18.57 },
  { ticker: "ELET3", name: "Eletrobras Centrais Elétricas ON", sector: "Energia Elétrica", category: "AÇÃO", current_price: 39.80, change_24h: 0.60, dividend_yield: 5.2, dividend_12m: 2.07, pl: 13.5, pvp: 0.82, roe: 6.8, margem_liquida: 14.5, divida_liquida_ebitda: 2.1, liquidez_corrente: 1.5, lpa: 2.95, vpa: 48.53 },
  { ticker: "ELET6", name: "Eletrobras PNB", sector: "Energia Elétrica", category: "AÇÃO", current_price: 43.50, change_24h: 0.50, dividend_yield: 5.5, dividend_12m: 2.39, pl: 14.7, pvp: 0.89, roe: 6.8, margem_liquida: 14.5, divida_liquida_ebitda: 2.1, liquidez_corrente: 1.5, lpa: 2.95, vpa: 48.53 },
  { ticker: "SBSP3", name: "Sabesp Cia de Saneamento Básico de SP", sector: "Saneamento", category: "AÇÃO", current_price: 92.40, change_24h: 1.25, dividend_yield: 4.2, dividend_12m: 3.88, pl: 14.5, pvp: 1.85, roe: 13.8, margem_liquida: 21.0, divida_liquida_ebitda: 1.8, liquidez_corrente: 1.5, lpa: 6.37, vpa: 49.94 },
  { ticker: "CSMG3", name: "Copasa Cia de Saneamento de MG", sector: "Saneamento", category: "AÇÃO", current_price: 21.50, change_24h: 0.25, dividend_yield: 9.6, dividend_12m: 2.06, pl: 6.2, pvp: 0.95, roe: 15.8, margem_liquida: 18.5, divida_liquida_ebitda: 1.4, liquidez_corrente: 1.4, lpa: 3.47, vpa: 22.63 },
  { ticker: "RADL3", name: "Raia Drogasil Farmácias", sector: "Saúde / Farmácias", category: "AÇÃO", current_price: 25.60, change_24h: 0.30, dividend_yield: 2.1, dividend_12m: 0.53, pl: 31.0, pvp: 5.20, roe: 17.5, margem_liquida: 3.1, divida_liquida_ebitda: 0.9, liquidez_corrente: 1.4, lpa: 0.82, vpa: 4.92 },
  { ticker: "HAPV3", name: "Hapvida NotreDame Intermédica", sector: "Saúde / Planos", category: "AÇÃO", current_price: 3.45, change_24h: -1.10, dividend_yield: 1.2, dividend_12m: 0.04, pl: 19.5, pvp: 0.55, roe: 2.9, margem_liquida: 1.5, divida_liquida_ebitda: 1.9, liquidez_corrente: 1.2, lpa: 0.17, vpa: 6.27 },
  { ticker: "RDOR3", name: "Rede D'Or São Luiz Hospitais", sector: "Saúde / Hospitais", category: "AÇÃO", current_price: 28.90, change_24h: 0.50, dividend_yield: 3.2, dividend_12m: 0.92, pl: 18.2, pvp: 2.15, roe: 12.5, margem_liquida: 6.2, divida_liquida_ebitda: 2.4, liquidez_corrente: 1.6, lpa: 1.58, vpa: 13.44 },
  { ticker: "CYRE3", name: "Cyrela Brazil Realty Construtora", sector: "Construção Civil", category: "AÇÃO", current_price: 21.30, change_24h: 0.20, dividend_yield: 7.8, dividend_12m: 1.66, pl: 7.2, pvp: 1.05, roe: 15.2, margem_liquida: 18.0, divida_liquida_ebitda: 0.8, liquidez_corrente: 2.2, lpa: 2.95, vpa: 20.28 },
  { ticker: "EZTC3", name: "EZTEC Empreendimentos", sector: "Construção Civil", category: "AÇÃO", current_price: 13.90, change_24h: 0.15, dividend_yield: 6.2, dividend_12m: 0.86, pl: 8.8, pvp: 0.75, roe: 8.9, margem_liquida: 19.5, divida_liquida_ebitda: -0.2, liquidez_corrente: 3.5, lpa: 1.57, vpa: 18.53 },

  // --- FUNDOS IMOBILIÁRIOS EXPANDIDOS ---
  { ticker: "KNCR11", name: "Kinea Rendimentos CDI FII", sector: "Imobiliário / Papel CDI", category: "FII", current_price: 102.30, change_24h: 0.08, dividend_yield: 12.8, dividend_12m: 13.09, pl: 8.5, pvp: 1.01, roe: 12.9, margem_liquida: 95.0, divida_liquida_ebitda: 0, liquidez_corrente: 2.2, lpa: 12.03, vpa: 101.28 },
  { ticker: "VISC11", name: "Vinci Shopping Centers FII", sector: "Imobiliário / Shoppings", category: "FII", current_price: 114.20, change_24h: 0.25, dividend_yield: 9.1, dividend_12m: 10.39, pl: 10.2, pvp: 0.94, roe: 9.4, margem_liquida: 80.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.5, lpa: 11.19, vpa: 121.48 },
  { ticker: "TGAR11", name: "TG Ativo Real FII Desenvolvimento", sector: "Imobiliário / Desenvolvimento", category: "FII", current_price: 116.80, change_24h: 0.15, dividend_yield: 13.5, dividend_12m: 15.76, pl: 8.0, pvp: 0.95, roe: 13.8, margem_liquida: 85.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.5, lpa: 14.60, vpa: 122.94 },
  { ticker: "VGIR11", name: "Valora RE FII Papel", sector: "Imobiliário / CRIs Papel", category: "FII", current_price: 9.65, change_24h: 0.10, dividend_yield: 13.2, dividend_12m: 1.27, pl: 7.8, pvp: 0.99, roe: 13.4, margem_liquida: 90.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.8, lpa: 1.23, vpa: 9.74 },
  { ticker: "CPTS11", name: "Capitânia Securities II FII Papel", sector: "Imobiliário / CRIs Papel", category: "FII", current_price: 7.75, change_24h: -0.15, dividend_yield: 11.8, dividend_12m: 0.91, pl: 8.2, pvp: 0.88, roe: 11.5, margem_liquida: 88.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.7, lpa: 0.94, vpa: 8.80 },
  { ticker: "HGBS11", name: "Hedge Brasil Shopping FII", sector: "Imobiliário / Shoppings", category: "FII", current_price: 198.50, change_24h: 0.20, dividend_yield: 8.9, dividend_12m: 17.66, pl: 10.9, pvp: 0.91, roe: 9.1, margem_liquida: 80.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.4, lpa: 18.21, vpa: 218.13 },
  { ticker: "RBRR11", name: "RBR Rendimento High Grade FII", sector: "Imobiliário / CRIs Papel", category: "FII", current_price: 88.40, change_24h: 0.10, dividend_yield: 11.2, dividend_12m: 9.90, pl: 9.1, pvp: 0.96, roe: 11.4, margem_liquida: 92.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.9, lpa: 9.71, vpa: 92.08 },
  { ticker: "HGRU11", name: "CSHG Renda Urbana FII Imóveis", sector: "Imobiliário / Varejo e Renda Urbana", category: "FII", current_price: 122.50, change_24h: 0.30, dividend_yield: 9.2, dividend_12m: 11.27, pl: 10.6, pvp: 0.98, roe: 9.8, margem_liquida: 85.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.6, lpa: 11.55, vpa: 125.00 },
  { ticker: "VGHF11", name: "Valora Hedge Fund FII Multiestratégia", sector: "Imobiliário / Multiestratégia", category: "FII", current_price: 8.45, change_24h: 0.10, dividend_yield: 12.5, dividend_12m: 1.05, pl: 8.1, pvp: 0.94, roe: 12.2, margem_liquida: 86.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.7, lpa: 1.04, vpa: 8.98 },
  { ticker: "XPLG11", name: "XP Log FII Galpões Logísticos", sector: "Imobiliário / Galpões Logísticos", category: "FII", current_price: 103.80, change_24h: 0.20, dividend_yield: 9.1, dividend_12m: 9.44, pl: 10.8, pvp: 0.93, roe: 8.9, margem_liquida: 79.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.5, lpa: 9.61, vpa: 111.61 },
  { ticker: "TRXF11", name: "TRX Real Estate FII Renda Urbana", sector: "Imobiliário / Imóveis Comerciais", category: "FII", current_price: 106.50, change_24h: 0.15, dividend_yield: 10.2, dividend_12m: 10.86, pl: 9.8, pvp: 1.02, roe: 10.8, margem_liquida: 82.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.6, lpa: 10.86, vpa: 104.41 },
];

// BUSCA NO UNIVERSO COMPLETO DA BOLSA B3 (AUTOCOMPLETE AO DIGITAR)
export function searchUniverseB3(query: string): B3Stock[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const matched = B3_UNIVERSE_DIRECTORY.filter((item) => {
    return (
      item.ticker.toLowerCase().includes(q) ||
      item.name.toLowerCase().includes(q) ||
      item.sector.toLowerCase().includes(q)
    );
  });

  return matched.slice(0, 10).map((base) => {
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

// GERENCIAMENTO DE ATIVOS FIXADOS PELO USUÁRIO (Armazenados localmente e na nuvem)
export function getCustomB3Assets(): B3Stock[] {
  try {
    const raw = localStorage.getItem("user_custom_b3_assets");
    if (raw) {
      const parsed: B3Stock[] = JSON.parse(raw);
      // Recalcula SEMPRE para garantir que não haja campos vazios por cache antigo
      return parsed.map((item) => {
        const calc = calculateB3Score({
          category: item.category,
          sector: item.sector,
          current_price: item.current_price,
          dividend_yield: item.dividend_yield,
          dividend_12m: item.dividend_12m,
          pl: item.pl,
          pvp: item.pvp,
          roe: item.roe,
          margem_liquida: item.margem_liquida,
          divida_liquida_ebitda: item.divida_liquida_ebitda,
          liquidez_corrente: item.liquidez_corrente,
          lpa: item.lpa,
          vpa: item.vpa,
        });
        return {
          ...item,
          ...calc,
        };
      });
    }
  } catch {}
  return [];
}

export function saveCustomB3Asset(asset: B3Stock): void {
  try {
    const calc = calculateB3Score({
      category: asset.category,
      sector: asset.sector,
      current_price: asset.current_price,
      dividend_yield: asset.dividend_yield,
      dividend_12m: asset.dividend_12m,
      pl: asset.pl,
      pvp: asset.pvp,
      roe: asset.roe,
      margem_liquida: asset.margem_liquida,
      divida_liquida_ebitda: asset.divida_liquida_ebitda,
      liquidez_corrente: asset.liquidez_corrente,
      lpa: asset.lpa,
      vpa: asset.vpa,
    });

    const fullAsset: B3Stock = {
      ...asset,
      ...calc,
      is_custom: true,
    };

    const current = getCustomB3Assets().filter((a) => a.ticker.toUpperCase() !== asset.ticker.toUpperCase());
    const updated = [fullAsset, ...current];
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
      await supabase.auth.updateUser({
        data: { custom_b3_assets: items },
      });
      return items;
    } else {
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

// Carrega a lista do painel B3: Lista Inicial (20 Pilares) + Ativos adicionados pelo usuário
export function getB3Assets(): B3Stock[] {
  const customList = getCustomB3Assets();
  const customTickers = new Set(customList.map((c) => c.ticker.toUpperCase()));

  const baseCalculated: B3Stock[] = INITIAL_B3_ASSETS.filter(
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
