import { defineEventHandler } from 'h3'
import { obterVersao } from '../../../lib/espaco'
import { comErroHttp, exigirEspaco } from '../../../utils/sessao'

/** Versão atual do espaço: o browser compara com a da sua fotografia. */
export default defineEventHandler(async (evento) => {
  const { idEspaco } = await exigirEspaco(evento)
  return { versao: await comErroHttp(() => obterVersao(idEspaco)) }
})
