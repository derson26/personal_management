import { defineEventHandler } from 'h3'
import { listarConvites } from '../../../../lib/partilha'
import { exigirEspaco } from '../../../../utils/sessao'

export default defineEventHandler(async (evento) => {
  const { idEspaco } = await exigirEspaco(evento, true)
  return listarConvites(idEspaco)
})
