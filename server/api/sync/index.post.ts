import { obterCodigoGrupo } from '../../utils/conexoes'
import { autenticar, erroHttp } from '../../utils/autenticacao'
import { armazenamentoEventos } from '../../utils/eventos'
import { LIMITES_SYNC, validarEventos } from '../../utils/limites-sync'

/**
 * Sincronização central (push + pull numa única chamada) — zero-knowledge.
 *
 * A `sala` é o código de partilha do grupo (todos os dispositivos do mesmo
 * grupo partilham a mesma sala). O dispositivo envia os seus eventos (já
 * cifrados ponta-a-ponta) e recebe de volta os eventos novos da sala. A dedup
 * por `id_evento` é feita no servidor (guardar) e no cliente (aplicar). O
 * servidor só vê o `id_evento` e o `payload` cifrado — nunca o conteúdo.
 *
 * O filtro `desde` permite ao cliente pedir apenas os eventos com `seq`
 * superior ao último que aplicou.
 */
export default defineEventHandler(async (evento) => {
  const id = await autenticar(evento)
  const corpo = (await readBody(evento)) ?? {}
  const sala = typeof corpo.sala === 'string' ? corpo.sala.trim().toUpperCase() : ''

  if (!sala) {
    throw createError({ statusCode: 400, statusMessage: 'Indica o código do grupo.' })
  }

  // A sala é o código de partilha do grupo; o dispositivo tem de lhe pertencer.
  const grupo = await obterCodigoGrupo(id)
  if (grupo !== sala) {
    throw createError({ statusCode: 403, statusMessage: 'Não fazes parte desta sala.' })
  }

  const desde = Number.isSafeInteger(corpo.desde) && corpo.desde >= 0 ? (corpo.desde as number) : 0

  try {
    const arm = armazenamentoEventos()
    await arm.guardar(sala, validarEventos(corpo.eventos))
    // Resposta paginada: com `mais`, o cliente volta a pedir a partir de `versao`.
    const pagina = await arm.listarDesde(sala, desde, LIMITES_SYNC.eventosPorResposta)
    return { ...pagina, epoch: await arm.epoch() }
  } catch (erro) {
    throw erroHttp(erro, 'Eventos inválidos.')
  }
})
