import { criarLimitador, regraPara } from '../utils/limite'
import { ipParaLimite } from '../utils/request'

const limitador = criarLimitador()

/** Aplica o limite de pedidos por IP a todas as rotas `/api/*`. */
export default defineEventHandler((evento) => {
  const caminho = getRequestURL(evento).pathname
  const alvo = regraPara(caminho)
  if (!alvo) return
  const espera = limitador.registar(`${alvo.grupo}:${ipParaLimite(evento)}`, alvo.regra)
  if (espera > 0) {
    setResponseHeader(evento, 'Retry-After', espera)
    throw createError({ statusCode: 429, statusMessage: 'Demasiados pedidos. Tenta de novo daqui a pouco.' })
  }
})
