import { createError, defineEventHandler, readRawBody } from 'h3'
import { substituirDados } from '../../../lib/espaco'
import { comErroHttp, exigirEspaco } from '../../../utils/sessao'

/**
 * Substitui os dados do espaço por um ficheiro SQLite desta app: importar os
 * dados que estavam só neste dispositivo, ou restaurar um backup descarregado.
 * Só o dono pode fazê-lo.
 */
export default defineEventHandler(async (evento) => {
  const { idEspaco, utilizador } = await exigirEspaco(evento, true)
  const corpo = await readRawBody(evento, false)
  if (!corpo || !corpo.length) throw createError({ statusCode: 400, statusMessage: 'Ficheiro vazio.' })
  return comErroHttp(() => substituirDados(idEspaco, utilizador.id, new Uint8Array(corpo)))
})
