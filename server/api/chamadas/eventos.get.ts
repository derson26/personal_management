import { createEventStream, defineEventHandler, getQuery, setResponseHeader } from 'h3'
import { ligarCliente } from '../../lib/chamadas'
import { obterSessao } from '../../lib/contas'
import { comErroHttp, exigirContaAtiva, lerTokenSessao } from '../../utils/sessao'

/** Mantém o canal vivo (os proxies fecham ligações paradas) e confirma a sessão. */
const INTERVALO_MS = 25_000

/** Canal de eventos das chamadas (SSE) deste cliente (`?cliente=`). */
export default defineEventHandler(async (evento) => {
  const { utilizador } = await exigirContaAtiva(evento)
  const canal = createEventStream(evento)
  const fechar = await comErroHttp(async () =>
    ligarCliente(utilizador, getQuery(evento).cliente, (e) => void canal.push(JSON.stringify(e)).catch(() => {})),
  )
  const relogio = setInterval(async () => {
    try {
      if (await obterSessao(lerTokenSessao(evento))) await canal.push({ event: 'vivo', data: '' })
      else await canal.close()
    } catch {
      // base de dados indisponível por momentos: tenta no próximo ciclo
    }
  }, INTERVALO_MS)
  canal.onClosed(() => {
    clearInterval(relogio)
    fechar()
  })
  // Sem isto alguns proxies guardam os eventos em vez de os entregarem logo.
  setResponseHeader(evento, 'X-Accel-Buffering', 'no')
  return canal.send()
})
