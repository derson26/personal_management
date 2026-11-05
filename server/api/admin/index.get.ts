import { defineEventHandler } from 'h3'
import { listarUtilizadoresAdmin, resumoAdmin } from '../../lib/admin'
import { exigirAdmin } from '../../utils/sessao'

/** Estatísticas de utilização e lista de contas (só admin). */
export default defineEventHandler(async (evento) => {
  await exigirAdmin(evento)
  return { resumo: await resumoAdmin(), utilizadores: await listarUtilizadoresAdmin() }
})
