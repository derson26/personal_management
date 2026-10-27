import { obterDispositivo, obterPares } from '../../utils/conexoes'

export default defineEventHandler((evento) => {
  const id = getQuery(evento).id
  if (typeof id !== 'string') return { dispositivo: null, pares: [] }
  return { dispositivo: obterDispositivo(id), pares: obterPares(id) }
})
