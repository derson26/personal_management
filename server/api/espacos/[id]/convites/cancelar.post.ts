import { defineEventHandler, readBody } from 'h3'
import { cancelarConvite } from '../../../../lib/partilha'
import { exigirEspaco } from '../../../../utils/sessao'

export default defineEventHandler(async (evento) => {
  const { idEspaco } = await exigirEspaco(evento, true)
  const corpo = (await readBody(evento)) ?? {}
  await cancelarConvite(idEspaco, Number(corpo.id))
  return { ok: true }
})
