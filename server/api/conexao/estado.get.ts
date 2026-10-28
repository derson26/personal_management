import { obterDispositivo, obterPares, marcarPresenca, obterCodigoGrupo } from '../../utils/conexoes'
import { browserDoCliente, ipDoCliente, paisDoIp } from '../../utils/request'

export default defineEventHandler(async (evento) => {
  const id = getQuery(evento).id
  if (typeof id !== 'string') return { dispositivo: null, pares: [], codigo: '' }

  // Cada consulta é um heartbeat: marca este dispositivo como online.
  const ip = ipDoCliente(evento)
  await marcarPresenca(id, { ip, browser: browserDoCliente(evento), pais: paisDoIp(ip) })

  return {
    dispositivo: await obterDispositivo(id),
    pares: await obterPares(id),
    codigo: await obterCodigoGrupo(id),
  }
})
