/**
 * PDF dos lembretes de gastos ou de rendimentos de um plano (`LembretesPlano.vue`), em painel
 * (`criarPdfPainel`): indicadores (total, n.º de lembretes e o próximo) e a tabela
 * com cada lembrete (data, quando, descrição, tipo, subtipo ou categoria e valor) e o total.
 */
import type { LembreteGasto, LembreteRendimento } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { formatarData, formatarMontante } from '~/utils/formato'
import { CORES_CATEGORIA_GASTO, corDaCategoriaGasto, nomeDaCategoriaGasto } from '~/utils/painel-gastos'
import { criarPdfPainel, hexParaRgb, type LinhaPainel } from '~/utils/pdf-painel'
import {
  categoriaDoLembrete,
  detalheDoLembrete,
  ordenarLembretes,
  proximoLembrete,
  quandoLembrete,
  rotuloTipoLembrete,
} from '~/utils/lembretes'

export type OpcoesPdfLembretes = {
  /** «Dezembro 2026 (EUR)» */
  plano: string
  sigla: string
  hoje?: string
} & (
  | { seccao?: 'gastos'; lembretes: LembreteGasto[] }
  | { seccao: 'rendimentos'; lembretes: LembreteRendimento[] }
)

export async function gerarPdfLembretes(o: OpcoesPdfLembretes): Promise<Uint8Array> {
  const m = (valor: number) => formatarMontante(valor, o.sigla)
  const deRendimentos = o.seccao === 'rendimentos'
  const lista = ordenarLembretes<LembreteGasto | LembreteRendimento>(o.lembretes)
  const painel = await criarPdfPainel(t(deRendimentos ? 'lembretes.tituloRendimentos' : 'lembretes.titulo'), {
    subtitulo: t(deRendimentos ? 'lembretes.listaRendimentos' : 'lembretes.lista', { plano: o.plano }),
    direita: t('lembretes.numero', { n: lista.length }),
    formatar: formatarMontante,
  })

  if (!lista.length) {
    painel.vazio(t('lembretes.semLembretes'))
    return await painel.guardar()
  }

  const total = lista.reduce((s, l) => s + l.valor, 0)
  const proximo = proximoLembrete(lista, o.hoje)
  painel.indicadores([
    { rotulo: t('comum.total'), valor: m(total), linhas: [{ rotulo: t('lembretes.numeroRotulo'), valor: String(lista.length) }] },
    proximo
      ? {
          rotulo: t('lembretes.proximo'),
          valor: formatarData(proximo.data),
          linhas: [
            { rotulo: proximo.descricao, valor: m(proximo.valor) },
            { rotulo: t('lembretes.quando'), valor: quandoLembrete(proximo.data, o.hoje).texto },
          ],
        }
      : { rotulo: t('lembretes.proximo'), valor: '—' },
  ])

  const linhas: LinhaPainel[] = lista.map((l) => ({
    celulas: [
      formatarData(l.data),
      quandoLembrete(l.data, o.hoje).texto,
      l.descricao,
      deRendimentos ? rotuloTipoLembrete(l) : nomeDaCategoriaGasto(categoriaDoLembrete(l)),
      detalheDoLembrete(l) || '—',
      m(l.valor),
    ],
    // Só os rendimentos «Por Categoria» têm a cor de uma categoria.
    ...(categoriaDoLembrete(l) in CORES_CATEGORIA_GASTO
      ? { marca: hexParaRgb(corDaCategoriaGasto(categoriaDoLembrete(l))) }
      : {}),
  }))
  linhas.push({ celulas: [t('comum.total'), '', '', '', '', m(total)], total: true })
  painel.tabela(
    t('lembretes.tabela'),
    [
      { titulo: t('lembretes.data'), peso: 1.2 },
      { titulo: t('lembretes.quando'), peso: 1.2 },
      { titulo: t('comum.descricao'), peso: 2 },
      { titulo: t('comum.tipo'), peso: 1.2 },
      { titulo: t(deRendimentos ? 'rendimentos.categoria' : 'comum.subtipo'), peso: 1.6 },
      { titulo: t('comum.valor'), peso: 1.2, direita: true },
    ],
    linhas,
  )
  return await painel.guardar()
}
