import { marcarPresenca } from '../../utils/conexoes'
import { autenticar } from '../../utils/autenticacao'
import { browserDoCliente, ipDoCliente, paisDoIp } from '../../utils/request'

/** Heartbeat de presença: marca o dispositivo como online agora (+ browser/país). */
export default defineEventHandler(async (evento) => {
  const id = await autenticar(evento)
  await marcarPresenca(id, {
    browser: browserDoCliente(evento),
    pais: paisDoIp(ipDoCliente(evento)),
  })
  return { ok: true }
})
