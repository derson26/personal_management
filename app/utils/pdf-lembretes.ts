/**
 * PDF dos lembretes de gastos de um plano (`/gastos/lembretes`), em painel
 * (`criarPdfPainel`): indicadores (total, n.º de lembretes e o próximo) e a tabela
 * com cada lembrete (data, quando, descrição, categoria, subtipo e valor) e o total.
 */
import type { LembreteGasto } from '~/types/dominio'
import { traduzir as t } from '~/composables/useI18n'
import { formatarData, formatarMontante } from '~/utils/formato'
import { corDaCategoriaGasto, nomeDaCategoriaGasto } from '~/utils/painel-gastos'
import { criarPdfPainel, hexParaRgb, type LinhaPainel } from '~/utils/pdf-painel'
import { ordenarLembretes, proximoLembrete, quandoLembrete } from '~/utils/lembretes'

export type OpcoesPdfLembretes = {
  /** «Dezembro 2026 (EUR)» */
  plano: string
  sigla: string
  lembretes: LembreteGasto[]
  hoje?: string
}

export async function gerarPdfLembretes(o: OpcoesPdfLembretes): Promise<Uint8Array> {
  const m = (valor: number) => formatarMontante(valor, o.sigla)
  const lista = ordenarLembretes(o.lembretes)
  const painel = await criarPdfPainel(t('lembretes.titulo'), {
    subtitulo: t('lembretes.lista', { plano: o.plano }),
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
      nomeDaCategoriaGasto(l.tipo_de_gasto),
      l.subtipo,
      m(l.valor),
    ],
    marca: hexParaRgb(corDaCategoriaGasto(l.tipo_de_gasto)),
  }))
  linhas.push({ celulas: [t('comum.total'), '', '', '', '', m(total)], total: true })
  painel.tabela(
    t('lembretes.tabela'),
    [
      { titulo: t('lembretes.data'), peso: 1.2 },
      { titulo: t('lembretes.quando'), peso: 1.2 },
      { titulo: t('comum.descricao'), peso: 2 },
      { titulo: t('comum.tipo'), peso: 1.2 },
      { titulo: t('comum.subtipo'), peso: 1.6 },
      { titulo: t('comum.valor'), peso: 1.2, direita: true },
    ],
    linhas,
  )
  return await painel.guardar()
}
