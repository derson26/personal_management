import { marcarPresenca } from '../../utils/conexoes'

/** Heartbeat de presença: marca o dispositivo como online agora. */
export default defineEventHandler(async (evento) => {
  const corpo = await readBody(evento)
  const id = typeof corpo.id === 'string' ? corpo.id.trim() : ''
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'ID em falta.' })
  }
  marcarPresenca(id)
  return { ok: true }
})
