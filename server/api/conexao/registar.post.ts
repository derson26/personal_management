import { registarDispositivo } from '../../utils/conexoes'

export default defineEventHandler(async (evento) => {
  const corpo = await readBody(evento)
  const nome = typeof corpo.nome === 'string' ? corpo.nome.trim() : ''
  return registarDispositivo(nome)
})
