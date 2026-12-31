/**
 * PDF das ações (posições) de uma conta de investimento: todas as ações (não só
 * a página visível), com o número de ações e o total de unidades no fim e a
 * tabelas «Última atualização» (de cada ação) e «Carteira da conta».
 */
import type { Conta, PosicaoInvestimento } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import type { TextoAcoes } from '~/composables/useTextoAcoes'
import { gerarPdfAnalise, type LinhaAnalise } from '~/utils/analise'
import { resumoCarteira, setaVariacao, textoBolsa, textoVariacaoPreco } from '~/utils/acoes'
import { nomePais } from '~/utils/bolsas'
import { ibanVisivel } from '~/utils/dominio'
import { formatarData, formatarDataHoraUtc, formatarDinheiro, formatarNumero } from '~/utils/formato'
import type { Lingua } from '~/i18n'

export async function gerarPdfAcoes(
  conta: Conta,
  posicoes: PosicaoInvestimento[],
  texto: TextoAcoes,
  lingua: Lingua,
): Promise<Uint8Array> {
  const vazio = {
    nome: '',
    tipo: '',
    industria: '',
    quantidade: '',
    data: '',
    isin: '',
    moeda: '',
    precoMedio: '',
    ultimo: '',
    variacao: '',
    paqvh: '',
    estrategia: '',
    capitalizacao: '',
    bolsa: '',
  }
  const linhas: LinhaAnalise[] = posicoes.map((p) => ({
    nome: p.nome || p.ticker,
    tipo: p.tipo,
    industria: p.industria || '—',
    quantidade: formatarNumero(p.quantidade, 4),
    data: p.data_compra ? formatarData(p.data_compra) : '—',
    isin: p.isin || '—',
    moeda: texto.acaoNoutraMoeda(p) ? `${texto.siglaDaAcao(p)} (${texto.textoCambio(p)})` : texto.siglaDaAcao(p),
    precoMedio: texto.valorDaAcao(p.preco_medio, p),
    ultimo: texto.valorDaAcao(p.preco_ultimo, p),
    variacao: texto.variacaoDaAcao(p) ? `${setaVariacao(texto.variacaoDaAcao(p)!.valor)} ${texto.textoVariacaoAcao(p)}` : '—',
    paqvh: texto.valorDaAcao(p.preco_venda_hoje, p),
    estrategia: texto.textoEstrategia(p.estrategia),
    capitalizacao: p.capitalizacao || '—',
    // País e bolsa numa só coluna (o A4 na horizontal já vai cheio).
    bolsa: [p.pais ? nomePais(p.pais, lingua) : '', textoBolsa(p)].filter(Boolean).join(' · ') || '—',
  }))
  const total = formatarNumero(posicoes.reduce((soma, p) => soma + (p.quantidade || 0), 0), 4)
  linhas.push(vazio, {
    ...vazio,
    nome: `${t('comum.total')} (${posicoes.length})`,
    quantidade: `${total} ${t('contas.unidades')}`,
    _negrito: '1',
  })
  // Última atualização de cada ação: tabela própria (na principal já não cabe outra
  // coluna sem partir as palavras).
  const seccaoAtualizacao = {
    titulo: t('contas.ultimaAtualizacao'),
    colunas: [
      { rotulo: t('contas.nomeAtivo'), chave: 'nome', alinharDireita: false },
      { rotulo: t('contas.ultimaAtualizacao'), chave: 'atualizado', alinharDireita: true },
    ],
    linhas: posicoes.map((p) => ({ nome: p.nome || p.ticker, atualizado: formatarDataHoraUtc(p.atualizado_em) })),
  }
  // Carteira da conta (tabela própria, no fim): Carteira de Investimento, Valor
  // Atual da Carteira e a variação (com a seta) numa linha, os valores por baixo.
  const carteira = resumoCarteira(conta)
  const seccaoCarteira = {
    titulo: t('contas.carteiraDaConta'),
    colunas: [
      { rotulo: t('contas.valorInvestido'), chave: 'investido', alinharDireita: true },
      { rotulo: t('contas.valorAtual'), chave: 'atual', alinharDireita: true },
      { rotulo: t('contas.variacao'), chave: 'variacao', alinharDireita: true },
    ],
    linhas: [{
      investido: formatarDinheiro(carteira.investido, conta.sigla_da_moeda),
      atual: formatarDinheiro(carteira.atual, conta.sigla_da_moeda),
      variacao: `${setaVariacao(carteira.variacao.valor)} ${textoVariacaoPreco(carteira.variacao, conta.sigla_da_moeda)}`,
    }],
  }
  const iban = ibanVisivel(conta)
  return await gerarPdfAnalise(
    `${t('contas.acoesInseridas')} - ${conta.nome}`,
    [
      { rotulo: t('contas.nomeAtivo'), chave: 'nome', peso: 2.8, alinharDireita: false },
      { rotulo: t('contas.tipoProduto'), chave: 'tipo', peso: 1.1, alinharDireita: false },
      { rotulo: t('contas.industria'), chave: 'industria', peso: 2, alinharDireita: false },
      { rotulo: t('contas.quantidade'), chave: 'quantidade', peso: 1.1, alinharDireita: true },
      { rotulo: t('contas.dataDeCompra'), chave: 'data', peso: 1.1, alinharDireita: true },
      { rotulo: t('contas.isin'), chave: 'isin', peso: 1.3, alinharDireita: true },
      { rotulo: t('comum.moeda'), chave: 'moeda', peso: 1.3, alinharDireita: false },
      { rotulo: t('contas.precoMedio'), chave: 'precoMedio', peso: 1.5, alinharDireita: true },
      { rotulo: t('contas.precoUltimo'), chave: 'ultimo', peso: 1.5, alinharDireita: true },
      { rotulo: t('contas.variacaoPreco'), chave: 'variacao', peso: 1.9, alinharDireita: true },
      { rotulo: t('contas.paqvhCurto'), chave: 'paqvh', peso: 1.5, alinharDireita: true },
      { rotulo: t('contas.estrategia'), chave: 'estrategia', peso: 1.1, alinharDireita: false },
      { rotulo: t('contas.capitalizacao'), chave: 'capitalizacao', peso: 1.1, alinharDireita: false },
      { rotulo: `${t('contas.pais')} · ${t('contas.bolsa')}`, chave: 'bolsa', peso: 1.6, alinharDireita: false },
    ],
    linhas,
    `${conta.nome}${iban ? ` · ${iban}` : ''} · ${conta.moeda} · ${posicoes.length} · ${t('contas.totalUnidades', { quantidade: total })}`,
    // Nome do ativo, indústria e títulos das colunas sempre completos; com as
    // colunas da estratégia, o A4 fica na horizontal.
    { paisagem: true, seccoes: [seccaoAtualizacao, seccaoCarteira] },
  )
}
