import { defineEventHandler, readBody } from 'h3'
import { autenticarUtilizador, criarSessao, listarEspacos } from '../../lib/contas'
import { browserDoCliente, sistemaDoCliente } from '../../utils/request'
import { comErroHttp, definirCookieSessao } from '../../utils/sessao'

/** Inicia sessão com email + password (o nome do dispositivo fica na sessão). */
export default defineEventHandler(async (evento) => {
  const corpo = (await readBody(evento)) ?? {}
  return comErroHttp(async () => {
    const utilizador = await autenticarUtilizador(corpo.email, corpo.password)
    const dispositivo = typeof corpo.dispositivo === 'string' ? corpo.dispositivo : ''
    definirCookieSessao(evento, await criarSessao(utilizador.id, dispositivo, browserDoCliente(evento), sistemaDoCliente(evento)))
    return { utilizador, espacos: await listarEspacos(utilizador.id) }
  })
})
