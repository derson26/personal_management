import { obterDispositivo, obterPar } from '../../utils/conexoes'

export default defineEventHandler((evento) => {
  const id = getQuery(evento).id
  if (typeof id !== 'string') return { dispositivo: null, par: null }
  return { dispositivo: obterDispositivo(id), par: obterPar(id) }
})
