import { restabelecer } from '../../utils/conexoes'
import { autenticar } from '../../utils/autenticacao'
import { ehCodigoValido } from '../../utils/codigo'

/**
 * Depois de o servidor perder o registo (deploy), o dispositivo pede para voltar
 * a ligar-se aos pares que guardou no browser. A ligação só é refeita quando o
 * par também o pedir (consentimento dos dois lados).
 */
export default defineEventHandler(async (evento) => {
  const id = await autenticar(evento)
  const corpo = (await readBody(evento)) ?? {}
  const pares = Array.isArray(corpo.pares)
    ? (corpo.pares as unknown[])
        .filter((p): p is string => typeof p === 'string')
        .map((p) => p.trim().toUpperCase())
        .filter((p) => ehCodigoValido(p))
        .slice(0, 50)
    : []
  await restabelecer(id, pares)
  return { ok: true }
})
