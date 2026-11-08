/**
 * Camada de repositório (CRUD genérico) para o SQLite WASM.
 * Portada de server/utils/recursos.ts, adaptada para correr no worker sobre sql.js.
 *
 * O acesso à BD é injetado via `ContextoBD`, o que mantém esta lógica testável em
 * Node (com sql.js) e desacoplada da implementação concreta.
 *
 * Notas de domínio (garantidas pela BD, não por esta camada):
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
  aposMudanca?: (ctx: ContextoBD) => void
}

export interface ContextoBD {
  consultar(sql: string, params?: unknown[]): Record<string, unknown>[]
  executar(sql: string, params?: unknown[]): { mudancas: number; ultimoId: number }
  transacao<T>(fn: () => T): T
  /** Próximo ID a usar numa tabela AUTOINCREMENT (0 = usar o AUTOINCREMENT da BD). */
  proximoId(tabela: string, chave: string): number
}

export type Linha = Record<string, unknown>

/** Ordenação cronológica de `mes_ano` no formato MM-AAAA. */
const ORDEM_MES = 'substr(mes_ano, 4, 4) DESC, substr(mes_ano, 1, 2) DESC'

/**
 * Mantém os estados dos planos coerentes com a recência do `mes_ano`:
 * o mais recente fica Ativo, o anterior fica Anterior e todos os mais antigos
 * ficam Arquivado.
 */
function atualizarEstadosPlano(ctx: ContextoBD): void {
  const planos = ctx.consultar(
    `SELECT mes_ano FROM Plano ORDER BY substr(mes_ano, 4, 4) DESC, substr(mes_ano, 1, 2) DESC`,
  ) as { mes_ano: string }[]

  planos.forEach((plano, indice) => {
    const estado = indice === 0 ? 'Ativo' : indice === 1 ? 'Anterior' : 'Arquivado'
    ctx.executar('UPDATE Plano SET estado = ? WHERE mes_ano = ?', [estado, plano.mes_ano])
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
    colunas: ['moeda', 'sigla_da_moeda', 'tipo_de_conta', 'subtipo_de_conta', 'iban_id', 'valor', 'valor_investido', 'valor_atual', 'nome', 'id_conta_mae'],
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
      'moeda',
      'sigla_da_moeda',
      'percentagem',
      'data_fim',
      'data_inicio',
      'valor_base',
      'duracao',
      'valor_retorno',
      'total_vencimento',
    ],
    obrigatorios: ['moeda', 'sigla_da_moeda', 'percentagem', 'data_fim'],
    inteiros: ['valor_base', 'duracao', 'valor_retorno', 'total_vencimento'],
    decimais: ['percentagem'],
    filtros: [],
    ordem: 'id_desafio DESC',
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
    obrigatorios: ['id_conta', 'tipo', 'ticker', 'nome', 'industria', 'quantidade'],
    inteiros: ['id_conta'],
    decimais: ['quantidade'],
    filtros: ['id_conta'],
    ordem: 'id_posicao DESC',
  },
  movimentos: {
    tabela: 'Movimento',
    chave: 'id_movimento',
    // `saldo_apos`, `criado_em`, `origem` e `origem_id` são calculados pela BD
    // (triggers/default) e ficam fora da lista de colunas escrevíveis; continuam a
    // ser lidos (SELECT *). `origem_investimento` marca os movimentos de investir.
    // `id_conta_contraparte`/`id_transferencia` identificam a contraparte e a
    // transferência (para anular a operação por inteiro).
    colunas: ['id_conta', 'tipo_operacao', 'data', 'descricao', 'valor', 'origem_investimento', 'id_conta_contraparte', 'id_transferencia'],
    obrigatorios: ['id_conta', 'tipo_operacao', 'data', 'valor'],
    inteiros: ['id_conta', 'valor', 'origem_investimento', 'id_conta_contraparte', 'id_transferencia'],
    decimais: [],
    filtros: ['id_conta', 'tipo_operacao', 'data'],
    ordem: 'data DESC, id_movimento DESC',
  },
}

/** Erro de domínio com mensagem legível (não é um erro técnico do sql.js). */
export class ErroRecurso extends Error {
  statusCode: number

  constructor(mensagem: string, statusCode = 400) {
    super(mensagem)
    this.name = 'ErroRecurso'
    this.statusCode = statusCode
  }
}

export function configRecurso(nome: string): ConfigRecurso {
  const config = RECURSOS[nome]
  if (!config) throw new ErroRecurso(`Recurso desconhecido: ${nome}`, 404)
  return config
}

/** Converte mensagens de erro do sql.js (constraint/trigger) em texto legível. */
function mapearErroSqlite(mensagem: string): string {
  if (/foreign key constraint failed/i.test(mensagem)) {
    return 'Este registo tem dados associados. Apaga primeiro os registos que dependem dele.'
  }
  if (/unique constraint failed: Desafio\.moeda/i.test(mensagem)) {
    return 'Já existe um desafio nesta moeda.'
  }
  return mensagem || 'Operação inválida na base de dados.'
}

function comBaseDados<T>(operacao: () => T): T {
  try {
    return operacao()
  } catch (erro) {
    if (erro instanceof ErroRecurso) throw erro
    const mensagem = erro instanceof Error ? erro.message : String(erro)
    throw new ErroRecurso(mapearErroSqlite(mensagem))
  }
}

export function listarRecurso(
  ctx: ContextoBD,
  config: ConfigRecurso,
  filtros: Record<string, unknown>,
): Linha[] {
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
  return ctx.consultar(sql, valores)
}

export function obterRecurso(ctx: ContextoBD, config: ConfigRecurso, chave: unknown): Linha {
  const linha = ctx.consultar(`SELECT * FROM ${config.tabela} WHERE ${config.chave} = ?`, [chave])[0]
  if (!linha) throw new ErroRecurso('Registo não encontrado', 404)
  return linha
}

function prepararValores(
  config: ConfigRecurso,
  corpo: Record<string, unknown>,
  parcial: boolean,
): { colunas: string[]; valores: unknown[] } {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) {
    throw new ErroRecurso('Corpo do pedido inválido')
  }

  for (const campo of Object.keys(corpo)) {
    if (!config.colunas.includes(campo)) {
      throw new ErroRecurso(`Campo desconhecido: ${campo}`)
    }
  }

  const enviados = config.colunas.filter((campo) => corpo[campo] !== undefined)

  if (parcial) {
    if (!enviados.length) throw new ErroRecurso('Nada para atualizar')
  } else {
    const faltam = config.obrigatorios.filter((campo) => !enviados.includes(campo))
    if (faltam.length) {
      throw new ErroRecurso(`Campos obrigatórios em falta: ${faltam.join(', ')}`)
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
      const numero = typeof bruto === 'number' ? bruto : Number(String(bruto).replace(',', '.'))
      if (!Number.isFinite(numero)) {
        throw new ErroRecurso(`Valor inválido para ${campo}`)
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

export function criarRecurso(ctx: ContextoBD, config: ConfigRecurso, corpo: Record<string, unknown>): Linha {
  return comBaseDados(() => {
    const { colunas, valores } = prepararValores(config, corpo, false)
    // Chave AUTOINCREMENT (não está nas colunas escrevíveis): gera o ID
    // explicitamente para o manter no intervalo deste dispositivo. Aplicar
    // eventos de outros dispositivos (com IDs mais altos) não pode empurrar a
    // sequência local para fora do intervalo.
    if (!config.colunas.includes(config.chave)) {
      const id = ctx.proximoId(config.tabela, config.chave)
      if (id > 0) {
        colunas.push(config.chave)
        valores.push(id)
      }
    }
    const marcadores = colunas.map(() => '?').join(', ')
    const info = ctx.executar(
      `INSERT INTO ${config.tabela} (${colunas.join(', ')}) VALUES (${marcadores})`,
      valores,
    )

    const indiceChave = colunas.indexOf(config.chave)
    const chave = indiceChave >= 0 ? valores[indiceChave] : info.ultimoId
    config.aposMudanca?.(ctx)
    return obterRecurso(ctx, config, chave)
  })
}

export function atualizarRecurso(
  ctx: ContextoBD,
  config: ConfigRecurso,
  chave: unknown,
  corpo: Record<string, unknown>,
): Linha {
  return comBaseDados(() => {
    const { colunas, valores } = prepararValores(config, corpo, true)
    const atribuicoes = colunas.map((campo) => `${campo} = ?`).join(', ')
    const info = ctx.executar(
      `UPDATE ${config.tabela} SET ${atribuicoes} WHERE ${config.chave} = ?`,
      [...valores, chave],
    )

    if (!info.mudancas) throw new ErroRecurso('Registo não encontrado', 404)
    config.aposMudanca?.(ctx)
    return obterRecurso(ctx, config, chave)
  })
}

export function removerRecurso(ctx: ContextoBD, config: ConfigRecurso, chave: unknown): { ok: true } {
  return comBaseDados(() => {
    // Numa transação para que as reversões de saldo (triggers de Gasto/Rendimento)
    // e a eliminação das linhas dependentes aconteçam de forma atómica.
    ctx.transacao(() => {
      for (const dependente of config.cascata ?? []) {
        ctx.executar(`DELETE FROM ${dependente.tabela} WHERE ${dependente.coluna} = ?`, [chave])
      }

      const info = ctx.executar(`DELETE FROM ${config.tabela} WHERE ${config.chave} = ?`, [chave])
      if (!info.mudancas) throw new ErroRecurso('Registo não encontrado', 404)
      config.aposMudanca?.(ctx)
    })

    return { ok: true as const }
  })
}
