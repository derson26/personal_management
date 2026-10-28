import { obterDispositivo, obterPares, marcarPresenca } from '../../utils/conexoes'

export default defineEventHandler((evento) => {
  const id = getQuery(evento).id
  if (typeof id !== 'string') return { dispositivo: null, pares: [] }
  // Cada consulta é um heartbeat: marca este dispositivo como online.
  marcarPresenca(id)
  return { dispositivo: obterDispositivo(id), pares: obterPares(id) }
})
