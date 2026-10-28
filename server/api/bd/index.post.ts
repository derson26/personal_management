import { obterCtx, persistir, exportar, importar, obterVersao, existeCentral } from '../../utils/bd-central'
import {
  configRecurso,
  listarRecurso,
  obterRecurso,
  criarRecurso,
  atualizarRecurso,
  removerRecurso,
  ErroRecurso,
} from '../../../app/db/repositorio'
import { investir, resgatar, transferencia } from '../../../app/db/operacoes'

/**
 * CRUD da base central (espelha o protocolo do worker do browser).
 *
 * O dispositivo emparelhado envia `{ codigo, tipo, recurso, chave, corpo }` e o
 * servidor aplica a operação na BD central do código e devolve o resultado. As
 * mutações são persistidas em disco.
 */
export default defineEventHandler(async (evento) => {
  const corpo = await readBody(evento)
  const codigo = typeof corpo.codigo === 'string' ? corpo.codigo.trim().toUpperCase() : ''
  const tipo = typeof corpo.tipo === 'string' ? corpo.tipo : ''

  if (!codigo) {
    throw createError({ statusCode: 400, statusMessage: 'Indica o código de partilha.' })
  }

  // `exportar`/`importar` não criam a BD: devolvem null/importam só se existir.
  // Assim a primeira sincronização consegue detetar que a BD ainda não existe.
  if (tipo === 'versao') {
    return { versao: obterVersao(codigo) }
  }
  if (tipo === 'exportar') {
    const bytes = await exportar(codigo)
    return { bytes: bytes ? Buffer.from(bytes).toString('base64') : null }
  }
  if (tipo === 'importar') {
    // Só importa se a BD central ainda não existir (o primeiro a sincronizar
    // torna-se a fonte de verdade; importações seguintes são ignoradas para
    // evitar que uma réplica mais antiga apague dados já partilhados).
    if (typeof corpo.bytes === 'string' && corpo.bytes && !existeCentral(codigo)) {
      const bytes = Uint8Array.from(Buffer.from(corpo.bytes, 'base64'))
      await importar(codigo, bytes)
    }
    return { ok: true }
  }

  const ctx = await obterCtx(codigo)

  try {
    let resposta: Record<string, unknown>

    switch (tipo) {
      case 'listar': {
        const config = configRecurso(corpo.recurso)
        resposta = { linhas: listarRecurso(ctx, config, corpo.filtros ?? {}) }
        break
      }
      case 'obter': {
        const config = configRecurso(corpo.recurso)
        resposta = { linha: obterRecurso(ctx, config, corpo.chave) }
        break
      }
      case 'criar': {
        const config = configRecurso(corpo.recurso)
        resposta = { linha: criarRecurso(ctx, config, corpo.corpo) }
        break
      }
      case 'atualizar': {
        const config = configRecurso(corpo.recurso)
        resposta = { linha: atualizarRecurso(ctx, config, corpo.chave, corpo.corpo) }
        break
      }
      case 'remover': {
        const config = configRecurso(corpo.recurso)
        resposta = { ok: removerRecurso(ctx, config, corpo.chave).ok }
        break
      }
      case 'investir': {
        resposta = investir(ctx, corpo.corpo)
        break
      }
      case 'resgatar': {
        const r = resgatar(ctx, corpo.corpo)
        resposta = { ok: r.ok, resgatado: r.resgatado, movimento: r.movimento }
        break
      }
      case 'transferencia': {
        const r = transferencia(ctx, corpo.corpo)
        resposta = { ok: r.ok, origem: r.origem, destino: r.destino, gasto: r.gasto }
        break
      }
      default:
        throw createError({ statusCode: 400, statusMessage: 'Operação inválida.' })
    }

    // Persiste apenas nas mutações.
    if (['criar', 'atualizar', 'remover', 'investir', 'resgatar', 'transferencia'].includes(tipo)) {
      persistir(codigo)
    }

    return resposta
  } catch (erro) {
    const statusCode = erro instanceof ErroRecurso ? erro.statusCode : 400
    const statusMessage = erro instanceof Error ? erro.message : 'Operação inválida na base de dados.'
    throw createError({ statusCode, statusMessage })
  }
})
