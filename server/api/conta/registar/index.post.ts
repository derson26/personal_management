import { defineEventHandler, readBody } from 'h3'
import { criarSessao, listarEspacos } from '../../../lib/contas'
import { concluirRegisto } from '../../../lib/registo'
import { browserDoCliente, sistemaDoCliente } from '../../../utils/request'
import { comErroHttp, definirCookieSessao } from '../../../utils/sessao'

/** Passo 3: com o email já confirmado, cria a conta com a password e inicia sessão neste dispositivo. */
export default defineEventHandler(async (evento) => {
  const corpo = (await readBody(evento)) ?? {}
  return comErroHttp(async () => {
    const utilizador = await concluirRegisto(corpo.pedido, corpo.password)
    const dispositivo = typeof corpo.dispositivo === 'string' ? corpo.dispositivo : ''
    definirCookieSessao(evento, await criarSessao(utilizador.id, dispositivo, browserDoCliente(evento), sistemaDoCliente(evento)))
    return { utilizador, espacos: await listarEspacos(utilizador.id) }
  })
})
