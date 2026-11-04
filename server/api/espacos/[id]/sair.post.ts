import { defineEventHandler } from 'h3'
import { sairDoEspaco } from '../../../lib/partilha'
import { comErroHttp, exigirEspaco } from '../../../utils/sessao'

/** Um membro deixa o espaço partilhado. */
export default defineEventHandler(async (evento) => {
  const { idEspaco, utilizador, papel } = await exigirEspaco(evento)
  await comErroHttp(() => sairDoEspaco(idEspaco, utilizador.id, papel))
  return { ok: true }
})
