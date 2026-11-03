import { defineEventHandler } from 'h3'
import { listarBackups } from '../../../../lib/espaco'
import { exigirEspaco } from '../../../../utils/sessao'

/** Backups automáticos guardados no servidor (os 10 mais recentes). */
export default defineEventHandler(async (evento) => {
  const { idEspaco } = await exigirEspaco(evento)
  return listarBackups(idEspaco)
})
