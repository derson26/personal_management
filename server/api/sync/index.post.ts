import { estaoEmparelhados } from '../../utils/conexoes'
import { guardarEventosServidor, type EventoServidor } from '../../utils/eventos'

/**
 * Sincronização central (push + pull numa única chamada).
 *
 * O dispositivo envia os seus eventos (cifrados) e recebe de volta TODOS os
 * eventos da sala (os seus e os do par). A dedup por `id_evento` é feita no
 * cliente. O servidor só vê o `id_evento` e o `payload` cifrado.
 */
export default defineEventHandler(async (evento) => {
  const corpo = await readBody(evento)
  const id = typeof corpo.id === 'string' ? corpo.id.trim().toUpperCase() : ''
  const sala = typeof corpo.sala === 'string' ? corpo.sala : ''
  const eventos = Array.isArray(corpo.eventos) ? (corpo.eventos as EventoServidor[]) : []

  const [a, b] = sala.split(':')
  if (!a || !b || a === b) {
    throw createError({ statusCode: 400, statusMessage: 'Sala inválida.' })
  }
  if (id !== a && id !== b) {
    throw createError({ statusCode: 403, statusMessage: 'Não fazes parte desta sala.' })
  }
  if (!(await estaoEmparelhados(a, b))) {
    throw createError({ statusCode: 403, statusMessage: 'Os dispositivos não estão emparelhados.' })
  }

  const todos = guardarEventosServidor(sala, eventos)
  return { eventos: todos }
})
