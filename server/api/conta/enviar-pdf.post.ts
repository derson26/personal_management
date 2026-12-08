import { defineEventHandler, readBody } from 'h3'
import { enviarPdfPorEmail } from '../../lib/enviar-pdf'
import { comErroHttp, exigirSessao } from '../../utils/sessao'

/** Envia o PDF de um dashboard (gerado no browser) para o email da própria conta. */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirSessao(evento)
  const corpo = (await readBody(evento)) ?? {}
  const para = await comErroHttp(() => enviarPdfPorEmail(utilizador.id, corpo))
  return { ok: true, para }
})
