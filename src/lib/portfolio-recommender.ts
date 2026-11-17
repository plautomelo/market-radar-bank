// src/lib/portfolio-recommender.ts
// ----------------------------------------------------------------
// Motor de Recomendação de Alocação por Perfil de Risco
// ----------------------------------------------------------------
// Recebe o capital disponível (em BRL ou USD) e o perfil de risco
// escolhido pelo usuário, e distribui o capital entre os melhores
// ativos B3 de acordo com seus scores calculados pelo motor analítico.
// ----------------------------------------------------------------

import { B3Stock, calculateB3Score } from "@/lib/b3";

/** Perfis de risco disponíveis */
export type PerfilRisco = "conservador" | "moderado" | "alto_risco";

/** Resultado de alocação para um ativo */
export interface AlocacaoAtivo {
  ticker: string;
  nome: string;
  setor: string;
  score: number;
  signal: string;
  pesoPct: number;    // participação no portfólio (0-100)
  valorBrl: number;   // valor em reais
  valorUsd: number;   // valor em dólares
  precoAtual: number; // preço atual em BRL
}

/**
 * Determina o perfil de risco com base na nota do ativo.
 * - Conservador:  score >= 65 (ativos mais seguros, nota alta)
 * - Moderado:     score >= 45 e < 65
 * - Alto risco:   score < 45  (maior risco / maior retorno potencial)
 */
export function getPerfilRisco(score: number): PerfilRisco {
  if (score >= 65) return "conservador";
  if (score >= 45) return "moderado";
  return "alto_risco";
}

/**
 * Gera uma recomendação de alocação de portfólio com base no perfil de risco.
 *
 * @param capitalBrl  Valor total a investir em Reais (BRL)
 * @param ativos      Lista de ativos B3 com cotações e fundamentos atualizados
 * @param perfil      Perfil de risco: "conservador" | "moderado" | "alto_risco"
 * @param taxaCambio  Taxa USD/BRL atual (padrão: 5.0)
 * @returns           Lista de alocações ordenadas por peso (maior primeiro)
 */
export function recomendarAlocacao(
  capitalBrl: number,
  ativos: B3Stock[],
  perfil: PerfilRisco,
  taxaCambio: number = 5.0
): AlocacaoAtivo[] {
  if (capitalBrl <= 0 || ativos.length === 0) return [];

  // 1️⃣ Calcular score de cada ativo e filtrar pelo perfil
  const ativosComScore = ativos
    .map((a) => {
      const calc = calculateB3Score({
        category: a.category,
        sector: a.sector,
        current_price: a.current_price,
        dividend_yield: a.dividend_yield,
        dividend_12m: a.dividend_12m,
        pl: a.pl,
        pvp: a.pvp,
        roe: a.roe,
        margem_liquida: a.margem_liquida,
        divida_liquida_ebitda: a.divida_liquida_ebitda,
        liquidez_corrente: a.liquidez_corrente,
        lpa: a.lpa,
        vpa: a.vpa,
        fundamentals_as_of: a.fundamentals_as_of,
      });
      return { ...a, scoreCalc: calc.score, signal: calc.signal };
    })
    .filter((a) => getPerfilRisco(a.scoreCalc) === perfil)
    .sort((a, b) => b.scoreCalc - a.scoreCalc);

  if (ativosComScore.length === 0) return [];

  // 2️⃣ Limitar a no máximo 10 ativos por perfil
  const top = ativosComScore.slice(0, 10);

  // 3️⃣ Normalizar scores: peso proporcional à nota
  const somaScores = top.reduce((s, a) => s + a.scoreCalc, 0);

  // 4️⃣ Calcular alocação proporcional
  return top.map((a) => {
    const peso = (a.scoreCalc / somaScores) * 100;
    const valorBrl = (peso / 100) * capitalBrl;
    const valorUsd = valorBrl / (taxaCambio > 0 ? taxaCambio : 5.0);

    return {
      ticker: a.ticker,
      nome: a.name,
      setor: a.sector,
      score: a.scoreCalc,
      signal: a.signal,
      pesoPct: Number(peso.toFixed(2)),
      valorBrl: Number(valorBrl.toFixed(2)),
      valorUsd: Number(valorUsd.toFixed(2)),
      precoAtual: a.current_price,
    };
  });
}

/**
 * Calcula quantas cotas de cada ativo é possível comprar com o valor alocado.
 */
export function calcularCotas(alocacoes: AlocacaoAtivo[]): (AlocacaoAtivo & { cotas: number; sobra: number })[] {
  return alocacoes.map((a) => {
    if (a.precoAtual <= 0) return { ...a, cotas: 0, sobra: a.valorBrl };
    const cotas = Math.floor(a.valorBrl / a.precoAtual);
    const sobra = Number((a.valorBrl - cotas * a.precoAtual).toFixed(2));
    return { ...a, cotas, sobra };
  });
}
