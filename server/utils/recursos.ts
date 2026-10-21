/**
 * CRUD genérico exposto em /api/recursos/:recurso.
 *
 * Cada recurso corresponde a uma tabela do schema criado via MCP `sqlite`.
 * Só as colunas listadas aqui podem ser lidas/escritas, o que mantém o
 * endpoint seguro sem duplicar um handler por tabela.
 *
 * Notas de domínio (garantidas pela BD, não pelo handler):
 * - percentagens são enviadas em % (10) e a BD converte para 0.10;
 * - dinheiro é enviado em cêntimos (1050 = 10,50 €);
 * - os triggers da BD atualizam o saldo das contas e recusam saldo insuficiente.
 */

export type ConfigRecurso = {
  tabela: string
  chave: string
  colunas: string[]
  obrigatorios: string[]
  inteiros: string[]
  decimais: string[]
  filtros: string[]
  ordem: string
  /** Tabelas dependentes a apagar antes do registo principal (chave estrangeira). */
  cascata?: { tabela: string; coluna: string }[]
  /** Executado após criar/atualizar/apagar (ex.: recalcular estados dos planos). */
  aposMudanca?: () => void
}

/** Ordenação cronológica de `mes_ano` no formato MM-AAAA. */
const ORDEM_MES = 'substr(mes_ano, 4, 4) DESC, substr(mes_ano, 1, 2) DESC'

/**
 * Mantém os estados dos planos coerentes com a recência do `mes_ano`:
 * o mais recente fica Ativo, o anterior fica Anterior e todos os mais antigos
 * ficam Arquivado.
 */
function atualizarEstadosPlano(): void {
  const db = useDatabase()
  const planos = db
    .prepare(
      `SELECT mes_ano FROM Plano ORDER BY substr(mes_ano, 4, 4) DESC, substr(mes_ano, 1, 2) DESC`,
    )
    .all() as { mes_ano: string }[]

  planos.forEach((plano, indice) => {
    const estado = indice === 0 ? 'Ativo' : indice === 1 ? 'Anterior' : 'Arquivado'
    db.prepare('UPDATE Plano SET estado = ? WHERE mes_ano = ?').run(estado, plano.mes_ano)
  })
}

export const RECURSOS: Record<string, ConfigRecurso> = {
  planos: {
    tabela: 'Plano',
    chave: 'mes_ano',
    colunas: ['mes_ano', 'moeda', 'sigla_da_moeda'],
    obrigatorios: ['mes_ano', 'moeda', 'sigla_da_moeda'],
    inteiros: [],
    decimais: [],
    filtros: ['estado', 'mes_ano'],
    ordem: ORDEM_MES,
    cascata: [
      { tabela: 'Gasto', coluna: 'mes_ano' },
      { tabela: 'Rendimento', coluna: 'mes_ano' },
      { tabela: 'Percentagem_Plano', coluna: 'mes_ano' },
    ],
    aposMudanca: atualizarEstadosPlano,
  },
  'percentagens-plano': {
    tabela: 'Percentagem_Plano',
    chave: 'id_percentagem_plano',
    colunas: [
      'mes_ano',
      'percentagem_lazer',
      'percentagem_poupanca',
      'percentagem_necessidade',
      'reforco_lazer',
      'reforco_poupanca',
      'reforco_necessidade',
    ],
    obrigatorios: [
      'mes_ano',
      'percentagem_lazer',
      'percentagem_poupanca',
      'percentagem_necessidade',
    ],
    inteiros: ['reforco_lazer', 'reforco_poupanca', 'reforco_necessidade'],
    decimais: ['percentagem_lazer', 'percentagem_poupanca', 'percentagem_necessidade'],
    filtros: ['mes_ano'],
    ordem: 'id_percentagem_plano DESC',
  },
  contas: {
    tabela: 'Conta',
    chave: 'id_conta',
    colunas: ['moeda', 'sigla_da_moeda', 'tipo_de_conta', 'iban_id', 'valor', 'valor_investido', 'valor_atual', 'nome', 'id_conta_mae'],
    obrigatorios: ['moeda', 'sigla_da_moeda', 'tipo_de_conta', 'iban_id', 'nome'],
    inteiros: ['valor', 'valor_investido', 'valor_atual', 'id_conta_mae'],
    decimais: [],
    filtros: ['tipo_de_conta'],
    ordem: 'nome COLLATE NOCASE',
  },
  gastos: {
    tabela: 'Gasto',
    chave: 'id_gasto',
    colunas: [
      'mes_ano',
      'id_conta',
      'moeda',
      'sigla_da_moeda',
      'tipo_de_gasto',
      'subtipo',
      'valor',
      'descricao',
      'data',
    ],
    obrigatorios: [
      'mes_ano',
      'id_conta',
      'moeda',
      'sigla_da_moeda',
      'tipo_de_gasto',
      'subtipo',
      'valor',
      'descricao',
    ],
    inteiros: ['id_conta', 'valor'],
    decimais: [],
    filtros: ['mes_ano', 'id_conta', 'tipo_de_gasto', 'subtipo'],
    ordem: 'id_gasto DESC',
  },
  rendimentos: {
    tabela: 'Rendimento',
    chave: 'id_rendimento',
    colunas: [
      'mes_ano',
      'id_conta',
      'moeda',
      'sigla_da_moeda',
      'tipo_de_rendimento',
      'valor',
      'descricao',
      'data',
    ],
    obrigatorios: [
      'mes_ano',
      'id_conta',
      'moeda',
      'sigla_da_moeda',
      'tipo_de_rendimento',
      'valor',
      'descricao',
    ],
    inteiros: ['id_conta', 'valor'],
    decimais: [],
    filtros: ['mes_ano', 'id_conta', 'tipo_de_rendimento'],
    ordem: 'id_rendimento DESC',
  },
  desafios: {
    tabela: 'Desafio',
    chave: 'id_desafio',
    colunas: [
      'capital_inicial',
      'objetivo_final',
      'esforco_mensal',
      'mes_inicio',
      'ano_inicio',
      'mes_fim',
      'ano_fim',
      'saldo_acumulado',
    ],
    obrigatorios: [
      'capital_inicial',
      'objetivo_final',
      'esforco_mensal',
      'mes_inicio',
      'ano_inicio',
      'mes_fim',
      'ano_fim',
      'saldo_acumulado',
    ],
    inteiros: [
      'capital_inicial',
      'objetivo_final',
      'esforco_mensal',
      'mes_inicio',
      'ano_inicio',
      'mes_fim',
      'ano_fim',
      'saldo_acumulado',
    ],
    decimais: [],
    filtros: [],
    ordem: 'id_desafio DESC',
  },
  'depositos-desafio': {
    tabela: 'Desafio_Plano_Deposito',
    chave: 'id_deposito_plano_desafio',
    colunas: ['id_desafio', 'mes_ano_pretacao', 'valor_a_depositar', 'realizado'],
    obrigatorios: ['id_desafio', 'valor_a_depositar'],
    inteiros: ['id_desafio', 'valor_a_depositar', 'realizado'],
    decimais: [],
    filtros: ['id_desafio'],
    ordem: 'id_deposito_plano_desafio',
  },
  'posicoes-investimento': {
    tabela: 'Posicao_Investimento',
    chave: 'id_posicao',
    colunas: [
      'id_conta',
      'tipo',
      'ticker',
      'nome',
      'isin',
      'industria',
      'quantidade',
      'data_compra',
    ],
    obrigatorios: ['id_conta', 'tipo', 'ticker', 'industria', 'quantidade'],
    inteiros: ['id_conta'],
    decimais: ['quantidade'],
    filtros: ['id_conta'],
    ordem: 'id_posicao DESC',
  },
  movimentos: {
    tabela: 'Movimento',
    chave: 'id_movimento',
    // `saldo_apos` e `criado_em` são calculados pela BD (triggers/default) e
    // ficam fora da lista de colunas escrevíveis; continuam a ser lidos (SELECT *).
    colunas: ['id_conta', 'tipo_operacao', 'data', 'descricao', 'valor'],
    obrigatorios: ['id_conta', 'tipo_operacao', 'data', 'valor'],
    inteiros: ['id_conta', 'valor'],
    decimais: [],
    filtros: ['id_conta', 'tipo_operacao', 'data'],
    ordem: 'data DESC, id_movimento DESC',
  },
}

export type Linha = Record<string, unknown>

export function configRecurso(nome: string): ConfigRecurso {
  const config = RECURSOS[nome]
  if (!config) {
    throw createError({ statusCode: 404, statusMessage: `Recurso desconhecido: ${nome}` })
  }
  return config
}

/** Converte erros de constraint/trigger do SQLite em respostas 400 legíveis. */
function relancarErro(erro: unknown): never {
  const possivel = erro as { statusCode?: number; code?: string; message?: string }
  if (typeof possivel?.statusCode === 'number') throw erro

  const codigo = possivel?.code ?? ''
  if (typeof codigo === 'string' && codigo.startsWith('SQLITE_')) {
    let mensagem = possivel.message ?? 'Operação inválida na base de dados.'
    if (/foreign key constraint failed/i.test(mensagem)) {
      mensagem = 'Este registo tem dados associados. Apaga primeiro os registos que dependem dele.'
    }
    throw createError({ statusCode: 400, statusMessage: mensagem, data: { mensagem } })
  }
  throw erro
}

function comBaseDados<T>(operacao: () => T): T {
  try {
    return operacao()
  } catch (erro) {
    return relancarErro(erro)
  }
}

export function listarRecurso(config: ConfigRecurso, filtros: Record<string, unknown>): Linha[] {
  const condicoes: string[] = []
  const valores: unknown[] = []

  for (const campo of config.filtros) {
    const valor = filtros[campo]
    if (valor === undefined || valor === null || valor === '') continue
    condicoes.push(`${campo} = ?`)
    valores.push(valor)
  }

  const onde = condicoes.length ? ` WHERE ${condicoes.join(' AND ')}` : ''
  const sql = `SELECT * FROM ${config.tabela}${onde} ORDER BY ${config.ordem}`
  return useDatabase().prepare(sql).all(...valores) as Linha[]
}

export function obterRecurso(config: ConfigRecurso, chave: unknown): Linha {
  const linha = useDatabase()
    .prepare(`SELECT * FROM ${config.tabela} WHERE ${config.chave} = ?`)
    .get(chave) as Linha | undefined
  if (!linha) throw createError({ statusCode: 404, statusMessage: 'Registo não encontrado' })
  return linha
}

function prepararValores(
  config: ConfigRecurso,
  corpo: Record<string, unknown>,
  parcial: boolean,
): { colunas: string[]; valores: unknown[] } {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
    throw createError({ statusCode: 400, statusMessage: 'Corpo do pedido inválido' })
  }

  for (const campo of Object.keys(corpo)) {
    if (!config.colunas.includes(campo)) {
      throw createError({ statusCode: 400, statusMessage: `Campo desconhecido: ${campo}` })
    }
  }

  const enviados = config.colunas.filter((campo) => corpo[campo] !== undefined)

  if (parcial) {
    if (!enviados.length) throw createError({ statusCode: 400, statusMessage: 'Nada para atualizar' })
  } else {
    const faltam = config.obrigatorios.filter((campo) => !enviados.includes(campo))
    if (faltam.length) {
      throw createError({
        statusCode: 400,
        statusMessage: `Campos obrigatórios em falta: ${faltam.join(', ')}`,
      })
    }
  }

  const colunas: string[] = []
  const valores: unknown[] = []

  for (const campo of enviados) {
    const bruto = corpo[campo]
    let valor: unknown = bruto

    if (bruto === null) {
      valor = null
    } else if (config.inteiros.includes(campo) || config.decimais.includes(campo)) {
      const numero =
        typeof bruto === 'number' ? bruto : Number(String(bruto).replace(',', '.'))
      if (!Number.isFinite(numero)) {
        throw createError({ statusCode: 400, statusMessage: `Valor inválido para ${campo}` })
      }
      valor = config.inteiros.includes(campo) ? Math.round(numero) : numero
    } else if (typeof bruto !== 'string') {
      valor = String(bruto)
    }

    colunas.push(campo)
    valores.push(valor)
  }

  return { colunas, valores }
}

export function criarRecurso(config: ConfigRecurso, corpo: Record<string, unknown>): Linha {
  return comBaseDados(() => {
    const { colunas, valores } = prepararValores(config, corpo, false)
    const marcadores = colunas.map(() => '?').join(', ')
    const info = useDatabase()
      .prepare(`INSERT INTO ${config.tabela} (${colunas.join(', ')}) VALUES (${marcadores})`)
      .run(...valores)

    const indiceChave = colunas.indexOf(config.chave)
    const chave = indiceChave >= 0 ? valores[indiceChave] : info.lastInsertRowid
    config.aposMudanca?.()
    return obterRecurso(config, chave)
  })
}

export function atualizarRecurso(
  config: ConfigRecurso,
  chave: unknown,
  corpo: Record<string, unknown>,
): Linha {
  return comBaseDados(() => {
    const { colunas, valores } = prepararValores(config, corpo, true)
    const atribuicoes = colunas.map((campo) => `${campo} = ?`).join(', ')
    const info = useDatabase()
      .prepare(`UPDATE ${config.tabela} SET ${atribuicoes} WHERE ${config.chave} = ?`)
      .run(...valores, chave)

    if (!info.changes) throw createError({ statusCode: 404, statusMessage: 'Registo não encontrado' })
    config.aposMudanca?.()
    return obterRecurso(config, chave)
  })
}

export function removerRecurso(config: ConfigRecurso, chave: unknown): { ok: true } {
  return comBaseDados(() => {
    const db = useDatabase()

    // Numa transação para que as reversões de saldo (triggers de Gasto/Rendimento)
    // e a eliminação das linhas dependentes aconteçam de forma atómica.
    db.transaction(() => {
      for (const dependente of config.cascata ?? []) {
        db.prepare(`DELETE FROM ${dependente.tabela} WHERE ${dependente.coluna} = ?`).run(chave)
      }

      const info = db
        .prepare(`DELETE FROM ${config.tabela} WHERE ${config.chave} = ?`)
        .run(chave)

      if (!info.changes) throw createError({ statusCode: 404, statusMessage: 'Registo não encontrado' })
      config.aposMudanca?.()
    })()

    return { ok: true as const }
  })
}
