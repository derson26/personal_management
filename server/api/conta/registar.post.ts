import { defineEventHandler, readBody } from 'h3'
import { criarSessao, listarEspacos, registarUtilizador } from '../../lib/contas'
import { browserDoCliente, sistemaDoCliente } from '../../utils/request'
import { comErroHttp, definirCookieSessao } from '../../utils/sessao'

/** Cria a conta (email + password) e inicia sessão neste dispositivo. */
export default defineEventHandler(async (evento) => {
  const corpo = (await readBody(evento)) ?? {}
  return comErroHttp(async () => {
    const utilizador = await registarUtilizador(corpo.email, corpo.nome, corpo.password)
    const dispositivo = typeof corpo.dispositivo === 'string' ? corpo.dispositivo : ''
    definirCookieSessao(evento, await criarSessao(utilizador.id, dispositivo, browserDoCliente(evento), sistemaDoCliente(evento)))
    return { utilizador, espacos: await listarEspacos(utilizador.id) }
  })
})
