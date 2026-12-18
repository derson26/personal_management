import type { PosicaoInvestimento } from '~/types/dominio'
import { converterParaConta, moedaDaAcao } from '~/utils/acoes'

/**
 * Textos e valores das ações (posições) de uma conta de investimento: moeda do
 * ativo, preços (com o convertido para a moeda da conta), câmbio, variação e
 * ganho/perda. Partilhado pelo popup das ações, pelo detalhe e pelo PDF.
 *
 * `siglaDaConta(idConta)` dá a moeda da conta de cada ação.
 */
export function useTextoAcoes(siglaDaConta: (idConta: number) => string) {
  const { t } = useI18n()

  /** Texto da estratégia (Manter/Acumular) traduzido, ou «—». */
  function textoEstrategia(estrategia: string | null): string {
    return estrategia === 'Manter' || estrategia === 'Acumular' ? t(`contas.estrategia${estrategia}`) : '—'
  }

  /** Moeda do ativo de uma ação (a da conta nas antigas). */
  function siglaDaAcao(posicao: PosicaoInvestimento): string {
    return moedaDaAcao(posicao, siglaDaConta(posicao.id_conta))
  }

  /** A ação está numa moeda diferente da conta? */
  function acaoNoutraMoeda(posicao: PosicaoInvestimento): boolean {
    return siglaDaAcao(posicao) !== siglaDaConta(posicao.id_conta)
  }

  /**
   * Valor (cêntimos) na moeda do ativo e, se for outra moeda e houver taxa, o
   * convertido para a moeda da conta: «150,00 US$ (≈ 138,00 €)».
   */
  function valorDaAcao(centimos: number | null, posicao: PosicaoInvestimento): string {
    if (centimos === null) return '—'
    const texto = formatarDinheiro(centimos, siglaDaAcao(posicao))
    if (!acaoNoutraMoeda(posicao)) return texto
    const convertido = converterParaConta(centimos, posicao.taxa_cambio)
    return convertido === null ? texto : `${texto} (≈ ${formatarDinheiro(convertido, siglaDaConta(posicao.id_conta))})`
  }

  /** «1 USD = 0,92 EUR» (ou «sem taxa de câmbio»). */
  function textoCambio(posicao: PosicaoInvestimento): string {
    if (!posicao.taxa_cambio) return t('contas.semTaxaCambio')
    return `1 ${siglaDaAcao(posicao)} = ${formatarNumero(posicao.taxa_cambio, 6)} ${siglaDaConta(posicao.id_conta)}`
  }

  /** Ganho/perda se vendesse hoje: (PAQVH − preço médio) × quantidade, em cêntimos (moeda do ativo). */
  function resultadoPotencial(posicao: PosicaoInvestimento): number | null {
    if (posicao.preco_medio === null || posicao.preco_venda_hoje === null) return null
    return Math.round((posicao.preco_venda_hoje - posicao.preco_medio) * posicao.quantidade)
  }

  /** Ganho/perda atual: (último preço − preço médio) × quantidade, em cêntimos (moeda do ativo). */
  function resultadoAtual(posicao: PosicaoInvestimento): number | null {
    if (posicao.preco_medio === null || posicao.preco_ultimo === null) return null
    return Math.round((posicao.preco_ultimo - posicao.preco_medio) * posicao.quantidade)
  }

  /** Variação de preço da ação (último − médio, por unidade), ou `null` sem os dois preços. */
  function variacaoDaAcao(posicao: PosicaoInvestimento) {
    return variacaoPreco(posicao.preco_medio, posicao.preco_ultimo)
  }

  /** «+1,50 US$ (+12,5%)», na moeda do ativo (ou «—»). */
  function textoVariacaoAcao(posicao: PosicaoInvestimento): string {
    return textoVariacaoPreco(variacaoDaAcao(posicao), siglaDaAcao(posicao))
  }

  /** Classe verde/vermelha da variação (nenhuma se for 0 ou não houver). */
  function classeVariacao(posicao: PosicaoInvestimento): string {
    const v = variacaoDaAcao(posicao)?.valor ?? 0
    return v > 0 ? 'saldo-conta__valor--positivo' : v < 0 ? 'saldo-conta__valor--negativo' : ''
  }

  return {
    textoEstrategia,
    siglaDaAcao,
    acaoNoutraMoeda,
    valorDaAcao,
    textoCambio,
    resultadoPotencial,
    resultadoAtual,
    variacaoDaAcao,
    textoVariacaoAcao,
    classeVariacao,
  }
}

export type TextoAcoes = ReturnType<typeof useTextoAcoes>
