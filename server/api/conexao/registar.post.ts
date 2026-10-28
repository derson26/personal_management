import { registarDispositivo } from '../../utils/conexoes'
import { browserDoCliente, ipDoCliente, paisDoIp } from '../../utils/request'

export default defineEventHandler(async (evento) => {
  const corpo = await readBody(evento)
  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : ''
  const id = typeof corpo.id === 'string' ? corpo.id.trim().toUpperCase() : ''
  const ip = ipDoCliente(evento)
  return registarDispositivo(
    nome,
    { ip, browser: browserDoCliente(evento), pais: paisDoIp(ip) },
    id || undefined,
  )
})
