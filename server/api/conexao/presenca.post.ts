import { marcarPresenca } from '../../utils/conexoes'
import { browserDoCliente, ipDoCliente, paisDoIp } from '../../utils/request'

/** Heartbeat de presença: marca o dispositivo como online agora (+ ip/browser/país). */
export default defineEventHandler(async (evento) => {
  const corpo = await readBody(evento)
  const id = typeof corpo.id === 'string' ? corpo.id.trim() : ''
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'ID em falta.' })
  }
  const ip = ipDoCliente(evento)
  await marcarPresenca(id, {
    ip,
    browser: browserDoCliente(evento),
    pais: paisDoIp(ip),
  })
  return { ok: true }
})
