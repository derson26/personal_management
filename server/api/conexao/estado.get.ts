import { obterDispositivo, obterPares, marcarPresenca, obterCodigoGrupo } from '../../utils/conexoes'
import { autenticar } from '../../utils/autenticacao'
import { browserDoCliente, ipDoCliente, paisDoIp } from '../../utils/request'

export default defineEventHandler(async (evento) => {
  // ID desconhecido (ex.: perdido num deploy): devolve vazio e o cliente re-regista-se.
  const id = await autenticar(evento, true)
  if (!id) return { dispositivo: null, pares: [], codigo: '' }

  // Cada consulta é um heartbeat: marca este dispositivo como online.
  await marcarPresenca(id, { browser: browserDoCliente(evento), pais: paisDoIp(ipDoCliente(evento)) })

  return {
    dispositivo: await obterDispositivo(id),
    pares: await obterPares(id),
    codigo: await obterCodigoGrupo(id),
  }
})
