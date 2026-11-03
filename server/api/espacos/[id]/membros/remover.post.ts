import { defineEventHandler, readBody } from 'h3'
import { removerMembro } from '../../../../lib/partilha'
import { comErroHttp, exigirEspaco } from '../../../../utils/sessao'

/** O dono deixa de partilhar o espaço com um membro. */
export default defineEventHandler(async (evento) => {
  const { idEspaco } = await exigirEspaco(evento, true)
  const corpo = (await readBody(evento)) ?? {}
  await comErroHttp(() => removerMembro(idEspaco, Number(corpo.id)))
  return { ok: true }
})
