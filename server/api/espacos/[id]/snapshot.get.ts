import { defineEventHandler, setResponseHeader } from 'h3'
import { obterSnapshot } from '../../../lib/espaco'
import { comErroHttp, exigirEspaco } from '../../../utils/sessao'

/** Fotografia completa da base do espaço (SQLite), para o browser ler também offline. */
export default defineEventHandler(async (evento) => {
  const { idEspaco } = await exigirEspaco(evento)
  const { bytes, versao } = await comErroHttp(() => obterSnapshot(idEspaco))
  setResponseHeader(evento, 'content-type', 'application/vnd.sqlite3')
  setResponseHeader(evento, 'cache-control', 'no-store')
  setResponseHeader(evento, 'x-versao', String(versao))
  return Buffer.from(bytes)
})
