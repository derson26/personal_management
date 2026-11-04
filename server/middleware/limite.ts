import { criarLimitador, regraPara } from '../utils/limite'
import { ipParaLimite } from '../utils/request'
import { erroComMensagem } from '../utils/sessao'

const limitador = criarLimitador()

/** Aplica o limite de pedidos por IP a todas as rotas `/api/*`. */
export default defineEventHandler((evento) => {
  // Em desenvolvimento (e nos testes e2e, que criam dezenas de contas) não limita.
  if (import.meta.dev) return
  const caminho = getRequestURL(evento).pathname
  const alvo = regraPara(caminho)
  if (!alvo) return
  const espera = limitador.registar(`${alvo.grupo}:${ipParaLimite(evento)}`, alvo.regra)
  if (espera > 0) {
    setResponseHeader(evento, 'Retry-After', espera)
    throw erroComMensagem(429, 'Demasiados pedidos. Tenta de novo daqui a pouco.')
  }
})
