/**
 * Guia «passo a passo» da página Informação: para cada item de «Como utilizar»
 * os passos, cada um com o texto (i18n `informacao.guia.<id>.<n>`) e a captura
 * em `public/guia/<id>-<n>.jpg` (geradas com `npm run guia:imagens`).
 */
import type { ChaveMensagem } from '~/i18n'

export type GuiaItem = {
  /** Chave do item em «Como utilizar». */
  passo: ChaveMensagem
  id: 'login' | 'contas' | 'plano' | 'rendimentos' | 'gastos' | 'desafio' | 'mensagens'
  /** Número de passos (e de imagens). */
  total: number
}

export const GUIA: GuiaItem[] = [
  { passo: 'informacao.passo1', id: 'login', total: 5 },
  { passo: 'informacao.passo2', id: 'contas', total: 3 },
  { passo: 'informacao.passo3', id: 'plano', total: 2 },
  { passo: 'informacao.passo4', id: 'rendimentos', total: 2 },
  { passo: 'informacao.passo5', id: 'gastos', total: 3 },
  { passo: 'informacao.passo6', id: 'desafio', total: 3 },
  { passo: 'informacao.passo7', id: 'mensagens', total: 5 },
]

export const tituloGuia = (item: GuiaItem) => `informacao.guia.${item.id}.titulo` as ChaveMensagem

export function passosGuia(item: GuiaItem): { texto: ChaveMensagem; imagem: string }[] {
  return Array.from({ length: item.total }, (_, i) => ({
    texto: `informacao.guia.${item.id}.${i + 1}` as ChaveMensagem,
    imagem: `/guia/${item.id}-${i + 1}.jpg`,
  }))
}
