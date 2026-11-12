import { defineEventHandler, readBody } from 'h3'
import { aplicarOperacao, lerOperacao } from '../../../lib/espaco'
import { comErroHttp, exigirEspaco } from '../../../utils/sessao'

/**
 * Aplica uma escrita ao espaço (criar/atualizar/remover, investir, resgatar,
 * transferir, ...). Qualquer membro pode escrever; apagar ou zerar os dados é
 * só do dono.
 */
export default defineEventHandler(async (evento) => {
  const corpo = await readBody(evento)
  const op = await comErroHttp(async () => lerOperacao(corpo))
  const { idEspaco, utilizador } = await exigirEspaco(evento, op.tipo === 'apagar' || op.tipo === 'apagar-mantendo-contas')
  return comErroHttp(() => aplicarOperacao(idEspaco, utilizador.id, op, utilizador.nome.trim() || utilizador.email))
})
