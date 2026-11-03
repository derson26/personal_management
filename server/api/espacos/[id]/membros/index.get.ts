import { defineEventHandler } from 'h3'
import { listarMembros } from '../../../../lib/partilha'
import { exigirEspaco } from '../../../../utils/sessao'

export default defineEventHandler(async (evento) => {
  const { idEspaco } = await exigirEspaco(evento)
  return listarMembros(idEspaco)
})
