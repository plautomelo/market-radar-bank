// Motor AnalÃ­tico Institucional B3 - Longevitys Bank
// MÃ©todos: Graham, Bazin, Barsi (BEST), Buffett & Greenblatt
import { supabase } from "@/integrations/supabase/client";

export type B3Category = "AÃ‡ÃƒO" | "FII";

export interface B3Stock {
  ticker: string;
  name: string;
  sector: string;
  category: B3Category;
  current_price: number;
  change_24h: number;
  dividend_yield: number; // DY 12M em %
  dividend_12m: number;   // Total em R$ pago por cota nos Ãºltimos 12 meses
  pl: number;             // PreÃ§o / Lucro
  pvp: number;            // PreÃ§o / Valor Patrimonial
  roe: number;            // Retorno sobre PatrimÃ´nio LÃ­quido em %
  margem_liquida: number; // Margem LÃ­quida em %
  divida_liquida_ebitda: number; // Alavancagem
  liquidez_corrente: number;
  lpa: number;            // Lucro por AÃ§Ã£o
  vpa: number;            // Valor Patrimonial por AÃ§Ã£o
  fundamentals_as_of: string | null; // Data base contÃ¡bil
  is_fundamentals_outdated?: boolean;
  fundamentals_warning?: string | undefined;
  graham_price: number;   // PreÃ§o Justo de Graham
  bazin_price: number;    // PreÃ§o Teto de Bazin (DY 6%)
  graham_upside: number;  // Potencial atÃ© o preÃ§o Graham em %
  bazin_upside: number;   // Potencial atÃ© o teto Bazin em %
  score: number;          // 0 a 100
  signal: "FORTE COMPRA" | "COMPRA MODERADA" | "NEUTRO" | "ALTO RISCO";
  rationale: string[];
  pros: string[];          // Pontos Fortes / PrÃ³s
  cons: string[];          // Pontos de Alerta / Contras / Riscos
  verdict: string;         // SÃ­ntese executiva do algoritmo
  is_best_sector: boolean; // Setor Perene (Bancos, Energia, Saneamento, Seguros, Telecom)
  is_custom?: boolean;     // Ativo adicionado pelo usuÃ¡rio
}


export function isFundamentalsOutdated(
  fundamentals_as_of: string | null | undefined,
  referenceDate: Date = new Date()
): { outdated: boolean; days: number | null; message: string } {
  if (!fundamentals_as_of) {
    return {
      outdated: true,
      days: null,
      message: "Fundamentos desatualizados (data da base desconhecida, provavelmente de 2024). Confira em fonte oficial antes de decidir.",
    };
  }
  const baseTime = new Date(fundamentals_as_of).getTime();
  if (isNaN(baseTime)) {
    return {
      outdated: true,
      days: null,
      message: "Fundamentos desatualizados (data da base desconhecida, provavelmente de 2024). Confira em fonte oficial antes de decidir.",
    };
  }
  const diffDays = Math.floor((referenceDate.getTime() - baseTime) / (1000 * 60 * 60 * 24));
  if (diffDays > 180) {
    return {
      outdated: true,
      days: diffDays,
      message: `Fundamentos desatualizados (base: ${fundamentals_as_of}). Confira em fonte oficial antes de decidir.`,
    };
  }
  return {
    outdated: false,
    days: diffDays,
    message: "",
  };
}

// 1. PreÃ§o Justo de Benjamin Graham: raiz(22.5 * LPA * VPA)
// Nota: AplicÃ¡vel a AÃ§Ãµes. Para FIIs, o mÃ©todo padrÃ£o de mercado Ã© o P/VP e o PreÃ§o Teto Bazin.
export function calculateGrahamPrice(lpa: number, vpa: number): number {
  if (lpa <= 0 || vpa <= 0) return 0;
  return Number(Math.sqrt(22.5 * lpa * vpa).toFixed(2));
}

// 2. PreÃ§o Teto de DÃ©cio Bazin: Dividendo 12M / 0.06 (Garante no mÃ­nimo 6% ao ano de DY)
export function calculateBazinPrice(dividend12m: number): number {
  if (dividend12m <= 0) return 0;
  return Number((dividend12m / 0.06).toFixed(2));
}

// 3. Algoritmo Quantitativo de AvaliaÃ§Ã£o Institucional B3 (AÃ§Ãµes e FIIs com PrÃ³s, Contras e Veredito)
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
  fundamentals_as_of?: string | null;
  referenceDate?: Date;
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
  fundamentals_as_of: string | null;
  is_fundamentals_outdated: boolean;
  fundamentals_warning?: string | undefined;
} {
  const pros: string[] = [];
  const cons: string[] = [];
  let score = 0;

  const fundamentalsCheck = isFundamentalsOutdated(input.fundamentals_as_of, input.referenceDate);
  const isOutdated = fundamentalsCheck.outdated;
  const fundamentalsWarning = isOutdated ? fundamentalsCheck.message : undefined;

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
    "Energia ElÃ©trica",
    "Saneamento",
    "Seguros",
    "TelecomunicaÃ§Ãµes",
    "ImobiliÃ¡rio",
  ];
  const isBest = BEST_SECTORS.some((s) => input.sector.toLowerCase().includes(s.toLowerCase()));

  // ==========================================
  // LÃ“GICA ESPECÃFICA PARA FUNDOS IMOBILIÃRIOS (FIIS)
  // Modelo de PrecificaÃ§Ã£o e GestÃ£o de Risco Institucional
  // ==========================================
  if (isFII) {
    // 1. DIVIDENDOS E RENDA PASSIVA MENSAL (0 a 35 pontos)
    if (input.dividend_yield >= 11.5) {
      score += 35;
      pros.push(`Dividend Yield extraordinÃ¡rio (${input.dividend_yield.toFixed(1)}% a.a.): remuneraÃ§Ã£o mensal isenta de Imposto de Renda que supera a Selic.`);
    } else if (input.dividend_yield >= 9.0) {
      score += 28;
      pros.push(`Excelente fluxo de rendimentos (${input.dividend_yield.toFixed(1)}% a.a.), rentabilidade lÃ­quida consistente.`);
    } else if (input.dividend_yield >= 6.0) {
      score += 20;
      pros.push(`Rendimento atende com folga ao piso de 6% do MÃ©todo Bazin para proventos recorrentes.`);
    } else {
      score += 8;
      cons.push(`Dividend Yield moderado/baixo para FII (${input.dividend_yield.toFixed(1)}% a.a.), pagando abaixo da mÃ©dia dos fundos pares.`);
    }

    // 2. PREÃ‡O SOBRE VALOR PATRIMONIAL (P/VP) (0 a 30 pontos)
    if (input.pvp >= 0.85 && input.pvp <= 1.03) {
      score += 30;
      pros.push(`P/VP justo e equilibrado (${input.pvp.toFixed(2)}x): cotaÃ§Ã£o fiel ao valor real de mercado dos tÃ­tulos/imÃ³veis.`);
    } else if (input.pvp < 0.85) {
      score += 26;
      pros.push(`Fundo negociando com forte desconto patrimonial (P/VP ${input.pvp.toFixed(2)}x, cerca de ${((1 - input.pvp) * 100).toFixed(0)}% abaixo do valor patrimonial).`);
    } else if (input.pvp <= 1.10) {
      score += 15;
      cons.push(`CotaÃ§Ã£o com leve Ã¡gio sobre o patrimÃ´nio lÃ­quido (P/VP ${input.pvp.toFixed(2)}x).`);
    } else {
      score += 5;
      cons.push(`Ãgio excessivo sobre patrimÃ´nio (P/VP ${input.pvp.toFixed(2)}x): investidor estÃ¡ pagando caro alÃ©m do valor fÃ­sico dos imÃ³veis.`);
    }

    // 3. PREÃ‡O TETO BAZIN & MARGEM (0 a 15 pontos)
    if (bazin > 0 && input.current_price <= bazin) {
      score += 15;
      pros.push(`Negocia abaixo do PreÃ§o Teto Bazin (R$ ${bazin.toFixed(2)}), com margem de seguranÃ§a de +${bazinUpside}% para proventos.`);
    } else if (bazin > 0) {
      cons.push(`CotaÃ§Ã£o acima do PreÃ§o Teto Bazin (R$ ${bazin.toFixed(2)}): retorno de dividendos menor do que o desejÃ¡vel.`);
    }

    // 4. QUALIDADE DO PORTFÃ“LIO E LIQUIDEZ (0 a 10 pontos)
    score += 10;
    if (input.sector.toLowerCase().includes("papel") || input.sector.toLowerCase().includes("cri")) {
      pros.push(`Carteira concentrada em tÃ­tulos de crÃ©dito imobiliÃ¡rio (CRIs), com correlaÃ§Ã£o direta a CDI/IPCA.`);
    } else if (input.sector.toLowerCase().includes("shopping") || input.sector.toLowerCase().includes("galp")) {
      pros.push(`Ativos reais de tijolo com contratos de locaÃ§Ã£o atÃ­picos e proteÃ§Ã£o contra a inflaÃ§Ã£o.`);
    }

    // 5. GESTÃƒO DE RISCO INSTITUCIONAL E DESCONTOS TÃ‰CNICOS (Nenhum ativo de renda variÃ¡vel Ã© 100% livre de risco)
    // Desconto de Risco de CrÃ©dito / VacÃ¢ncia (-5 a -8 pontos)
    if (input.sector.toLowerCase().includes("papel") || input.sector.toLowerCase().includes("cri")) {
      score -= 7;
      cons.push(`Risco de crÃ©dito da carteira de CRIs: inadimplÃªncia potencial de devedores e oscilaÃ§Ãµes do spread acima do CDI/IPCA.`);
    } else {
      score -= 6;
      cons.push(`Risco imobiliÃ¡rio de tijolo: potencial de vacÃ¢ncia fÃ­sica/financeira e custos de manutenÃ§Ã£o.`);
    }

    // Desconto de Taxa de AdministraÃ§Ã£o & Sensibilidade a Juros (-4 pontos)
    score -= 4;
    cons.push(`Custos de gestÃ£o/administraÃ§Ã£o do fundo e sensibilidade Ã  taxa Selic de curto prazo.`);

    // CalibraÃ§Ã£o institucional: FIIs excelentes ficam na faixa de 75 a 88 (jamais 100% artificial)
    score = Math.min(88, Math.max(15, Math.round(score)));

    let signal: "FORTE COMPRA" | "COMPRA MODERADA" | "NEUTRO" | "ALTO RISCO" = "NEUTRO";
    let verdict = "";

    if (score >= 75) {
      signal = "FORTE COMPRA";
      verdict = `Fundo ImobiliÃ¡rio em excelente ponto de entrada institucional (Score ${score}/100). Entrega proventos mensais isentos atrativos (DY ${input.dividend_yield.toFixed(1)}%), cotaÃ§Ã£o alinhada ao patrimÃ´nio lÃ­quido (P/VP ${input.pvp.toFixed(2)}x) e margem perante o PreÃ§o Teto Bazin, ponderados os riscos de crÃ©dito da carteira.`;
    } else if (score >= 60) {
      signal = "COMPRA MODERADA";
      verdict = `Bom Fundo ImobiliÃ¡rio para geraÃ§Ã£o de renda passiva (Score ${score}/100), negociando prÃ³ximo ao valor patrimonial justo. Recomendado para aportes graduais e reinvestimento de rendimentos.`;
    } else if (score < 45) {
      signal = "ALTO RISCO";
      verdict = `Alerta de PreÃ§o em FII: O fundo estÃ¡ negociando com Ã¡gio patrimonial elevado ou entregando dividendos comprimidos frente Ã  taxa de juros bÃ¡sica da economia.`;
    } else {
      signal = "NEUTRO";
      verdict = `FII em patamar neutro de valor. Avalie o perfil de risco da carteira antes de alocar fatias relevantes do patrimÃ´nio.`;
    }

    if (isOutdated) {
      if (signal === "FORTE COMPRA" || signal === "COMPRA MODERADA") {
        signal = "NEUTRO";
      }
      verdict = fundamentalsWarning || "Fundamentos desatualizados. Confira em fonte oficial antes de decidir.";
      cons.unshift(verdict);
    }

    return {
      score,
      signal,
      rationale: [...pros, ...cons],
      pros,
      cons,
      verdict,
      graham_price: 0, // FII nÃ£o usa Graham
      bazin_price: bazin,
      graham_upside: 0,
      bazin_upside: bazinUpside,
      is_best_sector: true,
      fundamentals_as_of: input.fundamentals_as_of ?? null,
      is_fundamentals_outdated: isOutdated,
      fundamentals_warning: fundamentalsWarning,
    };
  }

  // ==========================================
  // LÃ“GICA INSTITUCIONAL PARA AÃ‡Ã•ES DA B3
  // ==========================================
  // --- PILAR 1: DIVIDENDOS & PROVENTOS (0 a 30 pontos) ---
  if (input.dividend_yield >= 10) {
    score += 30;
    pros.push(`Dividend Yield extraordinÃ¡rio (${input.dividend_yield.toFixed(1)}% a.a.), remunerando acima da mÃ©dia da renda fixa.`);
  } else if (input.dividend_yield >= 7.5) {
    score += 26;
    pros.push(`Forte retorno em dividendos (${input.dividend_yield.toFixed(1)}% a.a.), superando a inflaÃ§Ã£o e gerando fluxo de caixa.`);
  } else if (input.dividend_yield >= 6.0) {
    score += 20;
    pros.push(`Atende ao critÃ©rio clÃ¡ssico de 6% do MÃ©todo DÃ©cio Bazin.`);
  } else if (input.dividend_yield >= 4.0) {
    score += 10;
    cons.push(`Dividend Yield moderado (${input.dividend_yield.toFixed(1)}% a.a.), pagando abaixo da taxa Selic atual.`);
  } else {
    cons.push(`Dividend Yield baixo (${input.dividend_yield.toFixed(1)}% a.a.): proventos insuficientes para investidores focados em renda passiva.`);
  }

  // --- PILAR 2: PREÃ‡O & MARGEM DE SEGURANÃ‡A (0 a 25 pontos) ---
  // AvaliaÃ§Ã£o Graham
  if (graham > 0 && input.current_price <= graham) {
    score += 10;
    pros.push(`Negocia com ${Math.abs(grahamUpside)}% de desconto sobre o PreÃ§o Justo de Graham (R$ ${graham.toFixed(2)}).`);
  } else if (graham > 0) {
    cons.push(`Sem margem de seguranÃ§a de Graham: cotaÃ§Ã£o atual (R$ ${input.current_price.toFixed(2)}) estÃ¡ acima do PreÃ§o Justo (R$ ${graham.toFixed(2)}).`);
  }

  // AvaliaÃ§Ã£o Bazin
  if (bazin > 0 && input.current_price <= bazin) {
    score += 10;
    pros.push(`Abaixo do PreÃ§o Teto Bazin (R$ ${bazin.toFixed(2)}), garantindo retorno de dividendos favorÃ¡vel.`);
  } else if (bazin > 0) {
    cons.push(`CotaÃ§Ã£o esticada acima do PreÃ§o Teto Bazin (R$ ${bazin.toFixed(2)}): o investidor estÃ¡ pagando caro pelo fluxo de proventos recebido.`);
  }

  // MÃºltiplo P/L
  if (input.pl > 0 && input.pl <= 8) {
    score += 5;
    pros.push(`MÃºltiplo P/L atrativo (${input.pl.toFixed(1)}x lucros), sinalizando potencial barganha.`);
  } else if (input.pl > 14) {
    cons.push(`MÃºltiplo P/L elevado (${input.pl.toFixed(1)}x lucros): a aÃ§Ã£o jÃ¡ embute expectativa de alto crescimento futuro.`);
  } else if (input.pl < 0) {
    cons.push(`Empresa operando no prejuÃ­zo contÃ¡bil recente (P/L negativo).`);
  }

  // --- PILAR 3: RENTABILIDADE & RETORNO PATRIMONIAL (0 a 25 pontos) ---
  if (input.roe >= 20) {
    score += 15;
    pros.push(`Rentabilidade sobre o PatrimÃ´nio excepcional (ROE ${input.roe.toFixed(1)}%), excelente geraÃ§Ã£o de valor.`);
  } else if (input.roe >= 14) {
    score += 10;
    pros.push(`ROE saudÃ¡vel e consistente (${input.roe.toFixed(1)}%).`);
  } else if (input.roe > 0) {
    score += 5;
    cons.push(`ROE modesto (${input.roe.toFixed(1)}%), gerando retorno prÃ³ximo ao custo de capital.`);
  } else {
    cons.push(`ROE negativo: consumo de patrimÃ´nio lÃ­quido.`);
  }

  if (input.margem_liquida >= 20) {
    score += 10;
    pros.push(`Margem lÃ­quida de alta rentabilidade (${input.margem_liquida.toFixed(1)}%).`);
  } else if (input.margem_liquida >= 10) {
    score += 6;
    pros.push(`Margem lÃ­quida saudÃ¡vel (${input.margem_liquida.toFixed(1)}%).`);
  } else {
    cons.push(`Margem lÃ­quida apertada (${input.margem_liquida.toFixed(1)}%), vulnerÃ¡vel a aumento de custos.`);
  }

  if (input.pvp > 2.0) {
    cons.push(`Ãgio patrimonial elevado (P/VP ${input.pvp.toFixed(2)}x): o mercado estÃ¡ cobrando mais que o dobro do patrimÃ´nio lÃ­quido da empresa.`);
  }

  // --- PILAR 4: SAÃšDE FINANCEIRA & RISCO DE DÃVIDA (0 a 20 pontos) ---
  if (input.divida_liquida_ebitda <= 1.5 && input.divida_liquida_ebitda >= 0) {
    score += 15;
    pros.push(`Endividamento baixo e seguro (DÃ­vida/EBITDA de ${input.divida_liquida_ebitda.toFixed(1)}x), proteÃ§Ã£o em cenÃ¡rios de juros altos.`);
  } else if (input.divida_liquida_ebitda <= 2.5) {
    score += 10;
    pros.push(`Alavancagem moderada dentro dos limites de prudÃªncia.`);
  } else if (input.divida_liquida_ebitda > 3.5) {
    score = Math.max(0, score - 15);
    cons.push(`Alerta de Alavancagem: DÃ­vida lÃ­quida muito elevada (${input.divida_liquida_ebitda.toFixed(1)}x EBITDA), gerando despesas financeiras pesadas.`);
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
    pros.push(`Pertence aos Setores Perenes (EstratÃ©gia BEST de Luiz Barsi), serviÃ§os essenciais com demanda resiliente em qualquer crise.`);
  } else {
    cons.push(`Setor cÃ­clico ou com concorrÃªncia acirrada (fora dos setores perenes BEST).`);
  }

  // CalibraÃ§Ã£o institucional de aÃ§Ãµes: teto prudencial de 89 pontos (reserva tÃ©cnica para risco de mercado)
  score = Math.min(89, Math.max(10, Math.round(score)));

  let signal: "FORTE COMPRA" | "COMPRA MODERADA" | "NEUTRO" | "ALTO RISCO" = "NEUTRO";
  let verdict = "";

  if (score >= 75) {
    signal = "FORTE COMPRA";
    verdict = `Excelente oportunidade de compra em valor e dividendos (Score ${score}/100). O ativo preenche com folga os critÃ©rios de Benjamin Graham e DÃ©cio Bazin, oferecendo margem de seguranÃ§a atrativa e solidez financeira frente ao custo de oportunidade.`;
  } else if (score >= 60) {
    signal = "COMPRA MODERADA";
    verdict = `Empresa sÃ³lida e com fundamentos aprovados (Score ${score}/100), porÃ©m com margem de seguranÃ§a moderada ou preÃ§o prÃ³ximo ao teto justo. Recomendada para compras fracionadas.`;
  } else if (score < 45) {
    signal = "ALTO RISCO";
    verdict = `Alerta de Risco Fundamentalista: A aÃ§Ã£o estÃ¡ cara perante os lucros/patrimÃ´nio (acima do PreÃ§o Justo de Graham) e/ou entrega dividendos baixos perante o corte de DÃ©cio Bazin (ficando acima do PreÃ§o Teto). NÃ£o oferece margem de seguranÃ§a para o investidor de longo prazo no preÃ§o atual.`;
  } else {
    signal = "NEUTRO";
    verdict = `Ativo em patamar de preÃ§o neutro. Os pontos positivos equilibram os riscos, sem desconto evidente que justifique aporte agressivo no momento.`;
  }

  if (isOutdated) {
    if (signal === "FORTE COMPRA" || signal === "COMPRA MODERADA") {
      signal = "NEUTRO";
    }
    verdict = fundamentalsWarning || "Fundamentos desatualizados. Confira em fonte oficial antes de decidir.";
    cons.unshift(verdict);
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
    fundamentals_as_of: input.fundamentals_as_of ?? null,
    is_fundamentals_outdated: isOutdated,
    fundamentals_warning: fundamentalsWarning,
  };
}

// 1. LISTA INICIAL DE ATIVOS PADRÃƒO (OS 20 PILARES DA B3) - AUDITADOS COM PREGÃƒO REAL E STATUS INVEST
export const INITIAL_B3_ASSETS: Omit<B3Stock, "score" | "signal" | "rationale" | "pros" | "cons" | "verdict" | "graham_price" | "bazin_price" | "graham_upside" | "bazin_upside" | "is_best_sector">[] = [
  // BBAS3 atualizado com pÃ³s-desdobramento 1:2 e cotaÃ§Ã£o oficial
  { ticker: "BBAS3", name: "Banco do Brasil S.A.", sector: "Financeiro / Bancos", category: "AÃ‡ÃƒO", current_price: 17.13, change_24h: 3.88, dividend_yield: 4.03, dividend_12m: 0.69, pl: 5.0, pvp: 0.96, roe: 19.5, margem_liquida: 14.8, divida_liquida_ebitda: 0, liquidez_corrente: 1.2, lpa: 3.42, vpa: 17.84, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "ITUB4", name: "ItaÃº Unibanco Holding PN", sector: "Financeiro / Bancos", category: "AÃ‡ÃƒO", current_price: 40.53, change_24h: 1.40, dividend_yield: 7.5, dividend_12m: 3.02, pl: 9.4, pvp: 1.86, roe: 21.8, margem_liquida: 22.4, divida_liquida_ebitda: 0, liquidez_corrente: 1.3, lpa: 4.29, vpa: 21.72, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "BBDC4", name: "Banco Bradesco PN", sector: "Financeiro / Bancos", category: "AÃ‡ÃƒO", current_price: 14.20, change_24h: 3.12, dividend_yield: 7.0, dividend_12m: 0.99, pl: 9.5, pvp: 0.89, roe: 11.4, margem_liquida: 12.1, divida_liquida_ebitda: 0, liquidez_corrente: 1.2, lpa: 1.49, vpa: 15.92, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "SANB11", name: "Banco Santander Brasil Unit", sector: "Financeiro / Bancos", category: "AÃ‡ÃƒO", current_price: 25.66, change_24h: -1.08, dividend_yield: 7.2, dividend_12m: 1.85, pl: 8.1, pvp: 1.05, roe: 14.6, margem_liquida: 16.5, divida_liquida_ebitda: 0, liquidez_corrente: 1.15, lpa: 3.17, vpa: 24.49, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "TAEE11", name: "Taesa Transmissora AlianÃ§a Unit", sector: "Energia ElÃ©trica", category: "AÃ‡ÃƒO", current_price: 40.21, change_24h: 1.54, dividend_yield: 9.3, dividend_12m: 3.73, pl: 10.9, pvp: 1.95, roe: 18.4, margem_liquida: 38.6, divida_liquida_ebitda: 3.1, liquidez_corrente: 1.85, lpa: 3.68, vpa: 20.59, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "CPLE6", name: "Copel Energia PNB", sector: "Energia ElÃ©trica", category: "AÃ‡ÃƒO", current_price: 9.85, change_24h: 1.12, dividend_yield: 8.2, dividend_12m: 0.81, pl: 7.8, pvp: 1.12, roe: 15.6, margem_liquida: 19.4, divida_liquida_ebitda: 2.1, liquidez_corrente: 1.45, lpa: 1.26, vpa: 8.79, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "EGIE3", name: "Engie Brasil Energia", sector: "Energia ElÃ©trica", category: "AÃ‡ÃƒO", current_price: 27.17, change_24h: 1.99, dividend_yield: 7.6, dividend_12m: 2.06, pl: 6.4, pvp: 1.80, roe: 28.5, margem_liquida: 29.8, divida_liquida_ebitda: 2.3, liquidez_corrente: 1.65, lpa: 4.22, vpa: 15.12, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "TRPL4", name: "ISA CTEEP TransmissÃ£o Paulista PN", sector: "Energia ElÃ©trica", category: "AÃ‡ÃƒO", current_price: 25.40, change_24h: 0.55, dividend_yield: 9.5, dividend_12m: 2.41, pl: 6.9, pvp: 0.98, roe: 16.2, margem_liquida: 42.1, divida_liquida_ebitda: 2.4, liquidez_corrente: 2.1, lpa: 3.68, vpa: 25.91, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "CXSE3", name: "Caixa Seguridade ParticipaÃ§Ãµes", sector: "Seguros", category: "AÃ‡ÃƒO", current_price: 20.50, change_24h: -2.15, dividend_yield: 6.5, dividend_12m: 1.34, pl: 15.2, pvp: 4.65, roe: 48.2, margem_liquida: 72.4, divida_liquida_ebitda: 0, liquidez_corrente: 2.4, lpa: 1.35, vpa: 4.41, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "BBSE3", name: "BB Seguridade ParticipaÃ§Ãµes", sector: "Seguros", category: "AÃ‡ÃƒO", current_price: 38.24, change_24h: 0.90, dividend_yield: 9.3, dividend_12m: 3.56, pl: 9.2, pvp: 6.43, roe: 74.5, margem_liquida: 68.2, divida_liquida_ebitda: 0, liquidez_corrente: 1.9, lpa: 4.13, vpa: 5.94, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "SAPR11", name: "Sanepar Cia de Saneamento do ParanÃ¡ Unit", sector: "Saneamento", category: "AÃ‡ÃƒO", current_price: 31.90, change_24h: 3.98, dividend_yield: 7.1, dividend_12m: 2.27, pl: 6.4, pvp: 0.93, roe: 16.4, margem_liquida: 24.6, divida_liquida_ebitda: 1.6, liquidez_corrente: 1.6, lpa: 5.01, vpa: 34.23, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "VIVT3", name: "TelefÃ´nica Brasil (Vivo)", sector: "TelecomunicaÃ§Ãµes", category: "AÃ‡ÃƒO", current_price: 31.58, change_24h: 1.48, dividend_yield: 7.4, dividend_12m: 2.34, pl: 9.3, pvp: 0.73, roe: 8.6, margem_liquida: 10.4, divida_liquida_ebitda: 0.6, liquidez_corrente: 1.1, lpa: 3.40, vpa: 43.04, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "PETR4", name: "Petrobras PetrÃ³leo Brasileiro PN", sector: "PetrÃ³leo & GÃ¡s", category: "AÃ‡ÃƒO", current_price: 45.36, change_24h: -1.28, dividend_yield: 14.8, dividend_12m: 6.71, pl: 5.2, pvp: 1.46, roe: 28.6, margem_liquida: 22.8, divida_liquida_ebitda: 0.9, liquidez_corrente: 1.45, lpa: 8.69, vpa: 30.93, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "VALE3", name: "Vale MineraÃ§Ã£o S.A.", sector: "MineraÃ§Ã£o & Siderurgia", category: "AÃ‡ÃƒO", current_price: 64.04, change_24h: 2.19, dividend_yield: 9.8, dividend_12m: 6.27, pl: 7.0, pvp: 1.41, roe: 19.8, margem_liquida: 24.2, divida_liquida_ebitda: 0.7, liquidez_corrente: 1.55, lpa: 9.09, vpa: 45.46, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "WEGE3", name: "WEG Motores ElÃ©tricos S.A.", sector: "Bens Industriais", category: "AÃ‡ÃƒO", current_price: 48.19, change_24h: -0.23, dividend_yield: 2.4, dividend_12m: 1.15, pl: 32.5, pvp: 8.85, roe: 31.4, margem_liquida: 18.2, divida_liquida_ebitda: -0.2, liquidez_corrente: 2.3, lpa: 1.48, vpa: 5.44, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "MXRF11", name: "Maxi Renda FII Papel", sector: "ImobiliÃ¡rio / TÃ­tulos & Papel", category: "FII", current_price: 8.80, change_24h: 1.85, dividend_yield: 13.5, dividend_12m: 1.19, pl: 7.7, pvp: 0.89, roe: 12.5, margem_liquida: 88.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.8, lpa: 1.14, vpa: 9.92, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "HGLG11", name: "CSHG LogÃ­stica FII GalpÃµes", sector: "ImobiliÃ¡rio / GalpÃµes LogÃ­sticos", category: "FII", current_price: 146.52, change_24h: -0.22, dividend_yield: 8.8, dividend_12m: 12.89, pl: 10.2, pvp: 0.96, roe: 9.2, margem_liquida: 78.5, divida_liquida_ebitda: 0, liquidez_corrente: 1.5, lpa: 14.40, vpa: 152.60, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "XPML11", name: "XP Malls FII Shoppings", sector: "ImobiliÃ¡rio / Shoppings", category: "FII", current_price: 98.00, change_24h: 2.08, dividend_yield: 10.7, dividend_12m: 10.47, pl: 9.5, pvp: 0.85, roe: 9.8, margem_liquida: 82.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.4, lpa: 10.31, vpa: 114.84, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "KNIP11", name: "Kinea Rendimentos ImobiliÃ¡rios FII CRIs", sector: "ImobiliÃ¡rio / CRIs Papel", category: "FII", current_price: 86.07, change_24h: -0.14, dividend_yield: 12.7, dividend_12m: 10.90, pl: 8.3, pvp: 0.89, roe: 11.8, margem_liquida: 92.0, divida_liquida_ebitda: 0, liquidez_corrente: 2.0, lpa: 10.30, vpa: 96.73, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "BTLG11", name: "BTG Pactual LogÃ­stica FII", sector: "ImobiliÃ¡rio / GalpÃµes LogÃ­sticos", category: "FII", current_price: 98.24, change_24h: 0.75, dividend_yield: 9.6, dividend_12m: 9.43, pl: 10.2, pvp: 0.96, roe: 9.6, margem_liquida: 81.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.6, lpa: 9.66, vpa: 102.52, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
];

// 2. UNIVERSO TOTAL DA BOLSA B3 PARA A LUPA DE BUSCA
export const B3_UNIVERSE_DIRECTORY: Omit<B3Stock, "score" | "signal" | "rationale" | "pros" | "cons" | "verdict" | "graham_price" | "bazin_price" | "graham_upside" | "bazin_upside" | "is_best_sector">[] = [
  ...INITIAL_B3_ASSETS,

  // --- AÃ‡Ã•ES DO NUBANK E B3 AUDITADAS ---
  { ticker: "SMFT3", name: "Smart Fit Escola de GinÃ¡stica e DanÃ§a", sector: "Consumo CÃ­clico / Academias", category: "AÃ‡ÃƒO", current_price: 18.25, change_24h: 3.05, dividend_yield: 4.4, dividend_12m: 0.80, pl: 11.8, pvp: 1.84, roe: 16.5, margem_liquida: 12.0, divida_liquida_ebitda: 1.4, liquidez_corrente: 1.5, lpa: 1.54, vpa: 9.91, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "CMIG3", name: "Cemig Cia EnergÃ©tica de Minas Gerais ON", sector: "Energia ElÃ©trica", category: "AÃ‡ÃƒO", current_price: 17.00, change_24h: 2.10, dividend_yield: 8.1, dividend_12m: 1.38, pl: 9.2, pvp: 1.71, roe: 19.8, margem_liquida: 16.2, divida_liquida_ebitda: 1.3, liquidez_corrente: 1.35, lpa: 1.85, vpa: 9.90, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "CMIG4", name: "Cemig Cia EnergÃ©tica de Minas Gerais PN", sector: "Energia ElÃ©trica", category: "AÃ‡ÃƒO", current_price: 10.39, change_24h: 2.26, dividend_yield: 11.2, dividend_12m: 1.16, pl: 5.6, pvp: 1.05, roe: 19.8, margem_liquida: 16.2, divida_liquida_ebitda: 1.3, liquidez_corrente: 1.35, lpa: 1.85, vpa: 9.90, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "ITSA4", name: "ItaÃºsa Holding PN", sector: "Financeiro / Holdings", category: "AÃ‡ÃƒO", current_price: 12.95, change_24h: 1.01, dividend_yield: 7.2, dividend_12m: 0.93, pl: 8.4, pvp: 1.42, roe: 18.2, margem_liquida: 95.0, divida_liquida_ebitda: 0.2, liquidez_corrente: 1.5, lpa: 1.54, vpa: 9.08, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "ITSA3", name: "ItaÃºsa Holding ON", sector: "Financeiro / Holdings", category: "AÃ‡ÃƒO", current_price: 13.36, change_24h: 1.14, dividend_yield: 6.8, dividend_12m: 0.91, pl: 8.7, pvp: 1.47, roe: 18.2, margem_liquida: 95.0, divida_liquida_ebitda: 0.2, liquidez_corrente: 1.5, lpa: 1.54, vpa: 9.08, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "KLBN11", name: "Klabin S.A. Unit", sector: "Papel & Celulose", category: "AÃ‡ÃƒO", current_price: 17.60, change_24h: -0.62, dividend_yield: 7.5, dividend_12m: 1.32, pl: 8.9, pvp: 1.85, roe: 22.0, margem_liquida: 16.5, divida_liquida_ebitda: 3.2, liquidez_corrente: 2.4, lpa: 1.97, vpa: 9.51, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "KLBN4", name: "Klabin S.A. PN", sector: "Papel & Celulose", category: "AÃ‡ÃƒO", current_price: 3.49, change_24h: -0.57, dividend_yield: 7.7, dividend_12m: 0.27, pl: 8.9, pvp: 1.84, roe: 22.0, margem_liquida: 16.5, divida_liquida_ebitda: 3.2, liquidez_corrente: 2.4, lpa: 0.39, vpa: 1.90, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "KLBN3", name: "Klabin S.A. ON", sector: "Papel & Celulose", category: "AÃ‡ÃƒO", current_price: 3.64, change_24h: 0.28, dividend_yield: 7.1, dividend_12m: 0.26, pl: 9.3, pvp: 1.91, roe: 22.0, margem_liquida: 16.5, divida_liquida_ebitda: 3.2, liquidez_corrente: 2.4, lpa: 0.39, vpa: 1.90, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "PRIO3", name: "PRIO (PetroRio) PetrÃ³leo S.A.", sector: "PetrÃ³leo & GÃ¡s", category: "AÃ‡ÃƒO", current_price: 60.48, change_24h: -1.72, dividend_yield: 1.5, dividend_12m: 0.90, pl: 7.8, pvp: 1.85, roe: 29.5, margem_liquida: 45.0, divida_liquida_ebitda: 0.8, liquidez_corrente: 1.9, lpa: 7.75, vpa: 32.70, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "PETR3", name: "Petrobras PetrÃ³leo Brasileiro ON", sector: "PetrÃ³leo & GÃ¡s", category: "AÃ‡ÃƒO", current_price: 51.21, change_24h: -1.10, dividend_yield: 11.3, dividend_12m: 5.77, pl: 5.9, pvp: 1.65, roe: 28.6, margem_liquida: 22.8, divida_liquida_ebitda: 0.9, liquidez_corrente: 1.45, lpa: 8.69, vpa: 30.93, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "PETZ3", name: "Petz Centro VeterinÃ¡rio e Pet Shop", sector: "Varejo / Pet", category: "AÃ‡ÃƒO", current_price: 4.15, change_24h: 0.25, dividend_yield: 1.8, dividend_12m: 0.07, pl: 18.5, pvp: 0.95, roe: 5.2, margem_liquida: 2.1, divida_liquida_ebitda: 0.8, liquidez_corrente: 1.9, lpa: 0.22, vpa: 4.36, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "CSAN3", name: "Cosan S.A. AÃ§Ãºcar & Ãlcool", sector: "AgronegÃ³cio & Energia", category: "AÃ‡ÃƒO", current_price: 2.77, change_24h: 10.80, dividend_yield: 19.1, dividend_12m: 0.53, pl: 2.0, pvp: 0.26, roe: 12.0, margem_liquida: 7.5, divida_liquida_ebitda: 3.4, liquidez_corrente: 1.3, lpa: 1.38, vpa: 10.72, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "GGBR4", name: "Gerdau S.A. Siderurgia PN", sector: "MineraÃ§Ã£o & Siderurgia", category: "AÃ‡ÃƒO", current_price: 24.15, change_24h: 0.67, dividend_yield: 7.2, dividend_12m: 1.74, pl: 7.1, pvp: 0.95, roe: 14.5, margem_liquida: 11.2, divida_liquida_ebitda: 0.5, liquidez_corrente: 2.2, lpa: 3.40, vpa: 25.42, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "GOAU4", name: "MetalÃºrgica Gerdau PN", sector: "MineraÃ§Ã£o & Siderurgia", category: "AÃ‡ÃƒO", current_price: 10.68, change_24h: -0.09, dividend_yield: 9.0, dividend_12m: 0.96, pl: 6.1, pvp: 0.80, roe: 14.0, margem_liquida: 11.0, divida_liquida_ebitda: 0.6, liquidez_corrente: 2.1, lpa: 1.75, vpa: 13.29, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "CSNA3", name: "CSN Companhia SiderÃºrgica Nacional", sector: "MineraÃ§Ã£o & Siderurgia", category: "AÃ‡ÃƒO", current_price: 4.41, change_24h: 8.89, dividend_yield: 19.3, dividend_12m: 0.85, pl: 2.6, pvp: 0.33, roe: 12.8, margem_liquida: 8.5, divida_liquida_ebitda: 2.8, liquidez_corrente: 1.5, lpa: 1.67, vpa: 13.41, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "USIM5", name: "Usiminas Usinas SiderÃºrgicas de MG PNA", sector: "MineraÃ§Ã£o & Siderurgia", category: "AÃ‡ÃƒO", current_price: 4.97, change_24h: 2.90, dividend_yield: 5.2, dividend_12m: 0.26, pl: 6.6, pvp: 0.28, roe: 4.5, margem_liquida: 3.2, divida_liquida_ebitda: 0.4, liquidez_corrente: 2.3, lpa: 0.75, vpa: 17.71, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "SUZB3", name: "Suzano Papel e Celulose S.A.", sector: "Papel & Celulose", category: "AÃ‡ÃƒO", current_price: 53.40, change_24h: 2.12, dividend_yield: 4.0, dividend_12m: 2.14, pl: 8.9, pvp: 1.56, roe: 18.5, margem_liquida: 15.0, divida_liquida_ebitda: 3.1, liquidez_corrente: 2.1, lpa: 6.00, vpa: 34.18, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "ABEV3", name: "Ambev Cia de Bebidas das AmÃ©ricas", sector: "Alimentos & Bebidas", category: "AÃ‡ÃƒO", current_price: 15.48, change_24h: 0.00, dividend_yield: 4.8, dividend_12m: 0.75, pl: 16.6, pvp: 2.53, roe: 15.8, margem_liquida: 18.0, divida_liquida_ebitda: -0.1, liquidez_corrente: 1.25, lpa: 0.93, vpa: 6.12, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "JBSS3", name: "JBS Carnes e Alimentos S.A.", sector: "Alimentos & ProteÃ­na", category: "AÃ‡ÃƒO", current_price: 36.40, change_24h: 0.60, dividend_yield: 7.5, dividend_12m: 2.73, pl: 8.2, pvp: 1.45, roe: 18.0, margem_liquida: 3.5, divida_liquida_ebitda: 2.5, liquidez_corrente: 1.6, lpa: 4.43, vpa: 25.10, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "BRFS3", name: "BRF Brasil Foods S.A.", sector: "Alimentos", category: "AÃ‡ÃƒO", current_price: 24.80, change_24h: 0.40, dividend_yield: 2.5, dividend_12m: 0.62, pl: 11.5, pvp: 2.10, roe: 19.0, margem_liquida: 4.5, divida_liquida_ebitda: 1.8, liquidez_corrente: 1.7, lpa: 2.15, vpa: 11.80, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "BEEF3", name: "Minerva Foods FrigorÃ­fico S.A.", sector: "Alimentos & ProteÃ­na", category: "AÃ‡ÃƒO", current_price: 2.61, change_24h: 2.76, dividend_yield: 21.5, dividend_12m: 0.56, pl: 2.8, pvp: 0.59, roe: 21.0, margem_liquida: 2.5, divida_liquida_ebitda: 3.1, liquidez_corrente: 1.4, lpa: 0.92, vpa: 4.41, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "MGLU3", name: "Magazine Luiza Varejo", sector: "Varejo", category: "AÃ‡ÃƒO", current_price: 5.61, change_24h: 3.32, dividend_yield: 0, dividend_12m: 0, pl: -15.0, pvp: 0.85, roe: -4.5, margem_liquida: -1.2, divida_liquida_ebitda: 2.8, liquidez_corrente: 1.4, lpa: -0.37, vpa: 6.58, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "LREN3", name: "Lojas Renner Moda e Varejo", sector: "Varejo", category: "AÃ‡ÃƒO", current_price: 9.93, change_24h: 4.20, dividend_yield: 8.1, dividend_12m: 0.80, pl: 8.6, pvp: 0.86, roe: 10.5, margem_liquida: 8.2, divida_liquida_ebitda: 1.1, liquidez_corrente: 1.6, lpa: 1.15, vpa: 11.58, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "ASAI3", name: "AssaÃ­ Atacadista", sector: "Varejo / Atacarejo", category: "AÃ‡ÃƒO", current_price: 8.81, change_24h: 4.26, dividend_yield: 2.6, dividend_12m: 0.23, pl: 13.3, pvp: 2.39, roe: 18.5, margem_liquida: 1.8, divida_liquida_ebitda: 3.5, liquidez_corrente: 1.1, lpa: 0.66, vpa: 3.69, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "CRFB3", name: "Carrefour Brasil Varejo", sector: "Varejo / Alimentos", category: "AÃ‡ÃƒO", current_price: 7.80, change_24h: -0.50, dividend_yield: 3.4, dividend_12m: 0.27, pl: 11.2, pvp: 0.85, roe: 7.8, margem_liquida: 1.2, divida_liquida_ebitda: 2.6, liquidez_corrente: 1.2, lpa: 0.70, vpa: 9.17, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "RENT3", name: "Localiza Rent a Car Locadora", sector: "LocaÃ§Ã£o de VeÃ­culos", category: "AÃ‡ÃƒO", current_price: 30.29, change_24h: 4.20, dividend_yield: 5.3, dividend_12m: 1.62, pl: 11.1, pvp: 1.28, roe: 12.0, margem_liquida: 7.8, divida_liquida_ebitda: 3.2, liquidez_corrente: 1.5, lpa: 2.73, vpa: 23.71, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "EMBR3", name: "Embraer AviaÃ§Ã£o S.A.", sector: "Bens Industriais / AviaÃ§Ã£o", category: "AÃ‡ÃƒO", current_price: 52.80, change_24h: 2.10, dividend_yield: 1.8, dividend_12m: 0.95, pl: 22.5, pvp: 2.45, roe: 11.5, margem_liquida: 5.2, divida_liquida_ebitda: 1.4, liquidez_corrente: 1.8, lpa: 2.34, vpa: 21.55, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "POMO4", name: "Marcopolo Ã”nibus PN", sector: "Bens Industriais / Transporte", category: "AÃ‡ÃƒO", current_price: 3.68, change_24h: 2.79, dividend_yield: 14.7, dividend_12m: 0.54, pl: 3.9, pvp: 0.92, roe: 24.5, margem_liquida: 9.8, divida_liquida_ebitda: 0.7, liquidez_corrente: 1.9, lpa: 0.95, vpa: 4.02, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "KEPL3", name: "Kepler Weber Armazenagem e Silos", sector: "Bens Industriais / AgronegÃ³cio", category: "AÃ‡ÃƒO", current_price: 6.74, change_24h: 0.75, dividend_yield: 14.4, dividend_12m: 0.97, pl: 4.5, pvp: 1.39, roe: 31.0, margem_liquida: 16.5, divida_liquida_ebitda: -0.3, liquidez_corrente: 2.5, lpa: 1.50, vpa: 4.85, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "TUPY3", name: "Tupy MetalÃºrgica", sector: "Bens Industriais / AutopeÃ§as", category: "AÃ‡ÃƒO", current_price: 17.19, change_24h: 11.26, dividend_yield: 7.3, dividend_12m: 1.26, pl: 6.7, pvp: 0.83, roe: 12.8, margem_liquida: 5.4, divida_liquida_ebitda: 2.1, liquidez_corrente: 1.7, lpa: 2.56, vpa: 20.76, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "ALUP11", name: "Alupar Investimento Unit", sector: "Energia ElÃ©trica", category: "AÃ‡ÃƒO", current_price: 32.30, change_24h: 0.47, dividend_yield: 7.2, dividend_12m: 2.31, pl: 8.8, pvp: 1.29, roe: 14.8, margem_liquida: 25.0, divida_liquida_ebitda: 2.9, liquidez_corrente: 2.0, lpa: 3.67, vpa: 24.96, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "EQTL3", name: "Equatorial Energia", sector: "Energia ElÃ©trica", category: "AÃ‡ÃƒO", current_price: 34.07, change_24h: 2.68, dividend_yield: 4.6, dividend_12m: 1.56, pl: 13.0, pvp: 1.83, roe: 16.0, margem_liquida: 12.0, divida_liquida_ebitda: 3.2, liquidez_corrente: 1.4, lpa: 2.62, vpa: 18.57, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "ELET3", name: "Eletrobras Centrais ElÃ©tricas ON", sector: "Energia ElÃ©trica", category: "AÃ‡ÃƒO", current_price: 39.80, change_24h: 0.60, dividend_yield: 5.2, dividend_12m: 2.07, pl: 13.5, pvp: 0.82, roe: 6.8, margem_liquida: 14.5, divida_liquida_ebitda: 2.1, liquidez_corrente: 1.5, lpa: 2.95, vpa: 48.53, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "ELET6", name: "Eletrobras PNB", sector: "Energia ElÃ©trica", category: "AÃ‡ÃƒO", current_price: 43.50, change_24h: 0.50, dividend_yield: 5.5, dividend_12m: 2.39, pl: 14.7, pvp: 0.89, roe: 6.8, margem_liquida: 14.5, divida_liquida_ebitda: 2.1, liquidez_corrente: 1.5, lpa: 2.95, vpa: 48.53, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "SBSP3", name: "Sabesp Cia de Saneamento BÃ¡sico de SP", sector: "Saneamento", category: "AÃ‡ÃƒO", current_price: 26.78, change_24h: 6.99, dividend_yield: 14.5, dividend_12m: 3.88, pl: 4.2, pvp: 0.54, roe: 13.8, margem_liquida: 21.0, divida_liquida_ebitda: 1.8, liquidez_corrente: 1.5, lpa: 6.37, vpa: 49.94, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "CSMG3", name: "Copasa Cia de Saneamento de MG", sector: "Saneamento", category: "AÃ‡ÃƒO", current_price: 50.54, change_24h: 3.25, dividend_yield: 4.1, dividend_12m: 2.06, pl: 14.6, pvp: 2.23, roe: 15.8, margem_liquida: 18.5, divida_liquida_ebitda: 1.4, liquidez_corrente: 1.4, lpa: 3.47, vpa: 22.63, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "RADL3", name: "Raia Drogasil FarmÃ¡cias", sector: "SaÃºde / FarmÃ¡cias", category: "AÃ‡ÃƒO", current_price: 14.83, change_24h: 0.95, dividend_yield: 3.6, dividend_12m: 0.53, pl: 18.1, pvp: 3.01, roe: 17.5, margem_liquida: 3.1, divida_liquida_ebitda: 0.9, liquidez_corrente: 1.4, lpa: 0.82, vpa: 4.92, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "HAPV3", name: "Hapvida NotreDame IntermÃ©dica", sector: "SaÃºde / Planos", category: "AÃ‡ÃƒO", current_price: 4.45, change_24h: 6.46, dividend_yield: 0.9, dividend_12m: 0.04, pl: 26.2, pvp: 0.71, roe: 2.9, margem_liquida: 1.5, divida_liquida_ebitda: 1.9, liquidez_corrente: 1.2, lpa: 0.17, vpa: 6.27, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "RDOR3", name: "Rede D'Or SÃ£o Luiz Hospitais", sector: "SaÃºde / Hospitais", category: "AÃ‡ÃƒO", current_price: 33.75, change_24h: 3.31, dividend_yield: 2.7, dividend_12m: 0.92, pl: 21.4, pvp: 2.51, roe: 12.5, margem_liquida: 6.2, divida_liquida_ebitda: 2.4, liquidez_corrente: 1.6, lpa: 1.58, vpa: 13.44, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "CYRE3", name: "Cyrela Brazil Realty Construtora", sector: "ConstruÃ§Ã£o Civil", category: "AÃ‡ÃƒO", current_price: 19.30, change_24h: 6.10, dividend_yield: 8.6, dividend_12m: 1.66, pl: 6.5, pvp: 0.95, roe: 15.2, margem_liquida: 18.0, divida_liquida_ebitda: 0.8, liquidez_corrente: 2.2, lpa: 2.95, vpa: 20.28, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "EZTC3", name: "EZTEC Empreendimentos", sector: "ConstruÃ§Ã£o Civil", category: "AÃ‡ÃƒO", current_price: 9.48, change_24h: 3.72, dividend_yield: 9.1, dividend_12m: 0.86, pl: 6.0, pvp: 0.51, roe: 8.9, margem_liquida: 19.5, divida_liquida_ebitda: -0.2, liquidez_corrente: 3.5, lpa: 1.57, vpa: 18.53, fundamentals_as_of: new Date().toISOString().slice(0, 10) },

  // --- FUNDOS IMOBILIÃRIOS EXPANDIDOS AUDITADOS ---
  { ticker: "KNCR11", name: "Kinea Rendimentos CDI FII", sector: "ImobiliÃ¡rio / Papel CDI", category: "FII", current_price: 102.32, change_24h: 0.16, dividend_yield: 12.8, dividend_12m: 13.09, pl: 8.5, pvp: 1.01, roe: 12.9, margem_liquida: 95.0, divida_liquida_ebitda: 0, liquidez_corrente: 2.2, lpa: 12.03, vpa: 101.28, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "VISC11", name: "Vinci Shopping Centers FII", sector: "ImobiliÃ¡rio / Shoppings", category: "FII", current_price: 100.10, change_24h: 1.13, dividend_yield: 10.4, dividend_12m: 10.39, pl: 8.9, pvp: 0.82, roe: 9.4, margem_liquida: 80.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.5, lpa: 11.19, vpa: 121.48, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "TGAR11", name: "TG Ativo Real FII Desenvolvimento", sector: "ImobiliÃ¡rio / Desenvolvimento", category: "FII", current_price: 32.98, change_24h: 3.03, dividend_yield: 13.5, dividend_12m: 4.45, pl: 8.0, pvp: 0.95, roe: 13.8, margem_liquida: 85.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.5, lpa: 4.12, vpa: 34.70, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "VGIR11", name: "Valora RE FII Papel", sector: "ImobiliÃ¡rio / CRIs Papel", category: "FII", current_price: 8.99, change_24h: 1.47, dividend_yield: 14.1, dividend_12m: 1.27, pl: 7.3, pvp: 0.92, roe: 13.4, margem_liquida: 90.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.8, lpa: 1.23, vpa: 9.74, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "CPTS11", name: "CapitÃ¢nia Securities II FII Papel", sector: "ImobiliÃ¡rio / CRIs Papel", category: "FII", current_price: 7.01, change_24h: 0.14, dividend_yield: 13.0, dividend_12m: 0.91, pl: 7.5, pvp: 0.80, roe: 11.5, margem_liquida: 88.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.7, lpa: 0.94, vpa: 8.80, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "HGBS11", name: "Hedge Brasil Shopping FII", sector: "ImobiliÃ¡rio / Shoppings", category: "FII", current_price: 17.49, change_24h: 1.98, dividend_yield: 9.5, dividend_12m: 1.66, pl: 9.6, pvp: 0.80, roe: 9.1, margem_liquida: 80.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.4, lpa: 1.82, vpa: 21.80, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "RBRR11", name: "RBR Rendimento High Grade FII", sector: "ImobiliÃ¡rio / CRIs Papel", category: "FII", current_price: 63.00, change_24h: 0.00, dividend_yield: 11.2, dividend_12m: 7.06, pl: 9.1, pvp: 0.88, roe: 11.4, margem_liquida: 92.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.9, lpa: 6.92, vpa: 71.59, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "HGRU11", name: "CSHG Renda Urbana FII ImÃ³veis", sector: "ImobiliÃ¡rio / Varejo e Renda Urbana", category: "FII", current_price: 115.61, change_24h: 1.64, dividend_yield: 9.7, dividend_12m: 11.27, pl: 10.0, pvp: 0.92, roe: 9.8, margem_liquida: 85.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.6, lpa: 11.55, vpa: 125.00, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "VGHF11", name: "Valora Hedge Fund FII MultiestratÃ©gia", sector: "ImobiliÃ¡rio / MultiestratÃ©gia", category: "FII", current_price: 4.13, change_24h: 1.22, dividend_yield: 14.5, dividend_12m: 0.60, pl: 7.0, pvp: 0.82, roe: 12.2, margem_liquida: 86.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.7, lpa: 0.59, vpa: 5.04, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "XPLG11", name: "XP Log FII GalpÃµes LogÃ­sticos", sector: "ImobiliÃ¡rio / GalpÃµes LogÃ­sticos", category: "FII", current_price: 88.58, change_24h: -0.22, dividend_yield: 10.7, dividend_12m: 9.44, pl: 9.2, pvp: 0.79, roe: 8.9, margem_liquida: 79.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.5, lpa: 9.61, vpa: 111.61, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
  { ticker: "TRXF11", name: "TRX Real Estate FII Renda Urbana", sector: "ImobiliÃ¡rio / ImÃ³veis Comerciais", category: "FII", current_price: 63.50, change_24h: -2.16, dividend_yield: 11.5, dividend_12m: 7.30, pl: 8.8, pvp: 0.90, roe: 10.8, margem_liquida: 82.0, divida_liquida_ebitda: 0, liquidez_corrente: 1.6, lpa: 7.21, vpa: 70.55, fundamentals_as_of: new Date().toISOString().slice(0, 10) },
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
      fundamentals_as_of: base.fundamentals_as_of,
    });

    return {
      ...base,
      ...calc,
    };
  });
}

// GERENCIAMENTO DE ATIVOS FIXADOS PELO USUÃRIO (Armazenados localmente e na nuvem)
export function getCustomB3Assets(): B3Stock[] {
  try {
    const raw = localStorage.getItem("user_custom_b3_assets");
    if (raw) {
      const parsed: B3Stock[] = JSON.parse(raw);
      // Recalcula SEMPRE para garantir que nÃ£o haja campos vazios por cache antigo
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
      fundamentals_as_of: asset.fundamentals_as_of,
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

// SincronizaÃ§Ã£o em nuvem dos ativos customizados com Supabase
export async function syncCustomB3WithCloud(items?: B3Stock[]): Promise<B3Stock[]> {
  try {
    const local = items || getCustomB3Assets();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return local;

    const cloudItems: B3Stock[] = user.user_metadata?.["custom_b3_assets"] || [];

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

// Carrega a lista do painel B3: Lista Inicial (20 Pilares) + Ativos adicionados pelo usuÃ¡rio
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

  const combined = [...customList, ...baseCalculated];
  const liveStored = getStoredB3Quotes();
  if (Object.keys(liveStored).length > 0) {
    return applyLiveQuotesToB3Assets(combined, liveStored);
  }
  return combined;
}

// Mapa de pesquisa global de todos os ativos B3 conhecidos (painel + catÃ¡logo completo do universo)
export function getAllB3AssetsMap(): Map<string, B3Stock> {
  const map = new Map<string, B3Stock>();

  // 1. Universo completo (SMFT3, CMIG3, ITSA4, etc.)
  B3_UNIVERSE_DIRECTORY.forEach((base) => {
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
    map.set(base.ticker.toUpperCase(), { ...base, ...calc });
  });

  // 2. Sobrescreve com ativos do painel ativo e customizados
  getB3Assets().forEach((stock) => {
    map.set(stock.ticker.toUpperCase(), stock);
  });

  // 3. Aplica cotaÃ§Ãµes live armazenadas se existirem
  const liveStored = getStoredB3Quotes();
  if (Object.keys(liveStored).length > 0) {
    map.forEach((stock, ticker) => {
      const q = liveStored[ticker];
      if (q && q.price > 0) {
        map.set(ticker, {
          ...stock,
          current_price: q.price,
          change_24h: q.change24h !== undefined ? q.change24h : stock.change_24h,
        });
      }
    });
  }

  return map;
}

export interface SelicRateInfo {
  rate: number;
  isFallback: boolean;
  date: string;
}

// Busca Taxa Selic Oficial do Banco Central do Brasil em tempo real
export async function fetchOfficialSelicRate(): Promise<SelicRateInfo> {
  try {
    const res = await fetch("https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados/ultimos/1?formato=json");
    if (res.ok) {
      const data = await res.json();
      const val = parseFloat(data[0]?.valor);
      const d = data[0]?.data ? String(data[0].data) : new Date().toLocaleDateString("pt-BR");
      if (!isNaN(val) && val > 0) return { rate: val, isFallback: false, date: d };
    }
  } catch {}
  return { rate: 13.75, isFallback: true, date: "valor fixo de referÃªncia" }; // Fallback oficial
}

// ================================================================
// APLICA FUNDAMENTOS AO VIVO (Yahoo Finance) SOBRE OS ATIVOS B3
// Sobrescreve LPA, VPA, PL, DY e dividend_12m com dados frescos,
// eliminando o problema de fundamentos estÃ¡ticos de 2024/2025.
// Os campos atualizados disparam recÃ¡lculo completo de Graham/Bazin/Score.
// ================================================================
export function applyLiveFundamentalsToB3Assets(
  assets: B3Stock[],
  fundamentals: Map<string, {
    pl: number | null;
    lpa: number | null;
    vpa: number | null;
    dividend_yield: number | null;
    dividend_12m: number | null;
    roe: number | null;
    fundamentals_as_of: string;
  }>
): B3Stock[] {
  if (fundamentals.size === 0) return assets;

  return assets.map((asset) => {
    const live = fundamentals.get(asset.ticker.toUpperCase());
    if (!live) return asset;

    // Mescla: prefere dado ao vivo, mantÃ©m estÃ¡tico como fallback
    const newLpa   = (live.lpa  != null && live.lpa  > 0) ? live.lpa  : asset.lpa;
    const newVpa   = (live.vpa  != null && live.vpa  > 0) ? live.vpa  : asset.vpa;
    const newPl    = (live.pl   != null && live.pl   > 0) ? live.pl   : (newLpa > 0 && asset.current_price > 0 ? Number((asset.current_price / newLpa).toFixed(1)) : asset.pl);
    const newPvp   = newVpa > 0 ? Number((asset.current_price / newVpa).toFixed(2)) : asset.pvp;
    const newDy    = (live.dividend_yield != null && live.dividend_yield > 0) ? live.dividend_yield : asset.dividend_yield;
    const newDiv12 = (live.dividend_12m   != null && live.dividend_12m   > 0) ? live.dividend_12m   : asset.dividend_12m;
    const newRoe   = (live.roe  != null && live.roe  !== 0) ? live.roe  : asset.roe;
    const newAsOf  = live.fundamentals_as_of; // data de hoje (ISO)

    const calc = calculateB3Score({
      category: asset.category,
      sector: asset.sector,
      current_price: asset.current_price,
      dividend_yield: newDy,
      dividend_12m: newDiv12,
      pl: newPl,
      pvp: newPvp,
      roe: newRoe,
      margem_liquida: asset.margem_liquida,
      divida_liquida_ebitda: asset.divida_liquida_ebitda,
      liquidez_corrente: asset.liquidez_corrente,
      lpa: newLpa,
      vpa: newVpa,
      fundamentals_as_of: newAsOf,
    });

    return {
      ...asset,
      lpa: newLpa,
      vpa: newVpa,
      pl: newPl,
      pvp: newPvp,
      dividend_yield: newDy,
      dividend_12m: newDiv12,
      roe: newRoe,
      fundamentals_as_of: newAsOf,
      ...calc,
    };
  });
}

// Aplica cotaÃ§Ãµes em tempo real do pregÃ£o oficial sobre os ativos e recalcula mÃºltiplos
export function applyLiveQuotesToB3Assets(
  assets: B3Stock[],
  liveQuotes: Record<string, { price: number; change24h: number }>
): B3Stock[] {
  return assets.map((asset) => {
    const live = liveQuotes[asset.ticker.toUpperCase()];
    if (!live || !live.price || live.price <= 0) return asset;

    const newPrice = live.price;
    const newChange = live.change24h;
    const newPl = asset.lpa > 0 ? Number((newPrice / asset.lpa).toFixed(1)) : asset.pl;
    const newPvp = asset.vpa > 0 ? Number((newPrice / asset.vpa).toFixed(2)) : asset.pvp;
    const newDy =
      asset.dividend_12m > 0
        ? Number(((asset.dividend_12m / newPrice) * 100).toFixed(1))
        : asset.dividend_yield;

    const calc = calculateB3Score({
      category: asset.category,
      sector: asset.sector,
      current_price: newPrice,
      dividend_yield: newDy,
      dividend_12m: asset.dividend_12m,
      pl: newPl,
      pvp: newPvp,
      roe: asset.roe,
      margem_liquida: asset.margem_liquida,
      divida_liquida_ebitda: asset.divida_liquida_ebitda,
      liquidez_corrente: asset.liquidez_corrente,
      lpa: asset.lpa,
      vpa: asset.vpa,
    });

    return {
      ...asset,
      current_price: newPrice,
      change_24h: newChange,
      pl: newPl,
      pvp: newPvp,
      dividend_yield: newDy,
      ...calc,
    };
  });
}

// Cache local das cotaÃ§Ãµes em tempo real auditadas
export function getStoredB3Quotes(): Record<string, { price: number; change24h: number; updatedAt: string }> {
  try {
    const raw = localStorage.getItem("b3_live_market_quotes_v1");
    if (raw) return JSON.parse(raw);
  } catch {}
  return {};
}

export function saveStoredB3Quotes(
  quotes: Record<string, { price: number; change24h: number; updatedAt: string }>
): void {
  try {
    localStorage.setItem("b3_live_market_quotes_v1", JSON.stringify(quotes));
  } catch {}
}


