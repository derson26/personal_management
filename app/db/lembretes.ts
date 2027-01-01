/**
 * Lembretes de gastos (`Lembrete_Gasto`, recurso `lembretes-gasto`) e de rendimentos
 * (`Lembrete_Rendimento`, recurso `lembretes-rendimento`): avisos de gastos fixos
 * (débitos, pagamentos) ou de dinheiro a receber (salário), com a data, por plano
 * (mês + moeda). Não mexem em saldos nem no disponível do plano.
 *
 * - Ao criar/editar, o plano (mes_ano + sigla_da_moeda) tem de existir; a moeda
 *   é sempre a do plano.
 * - Ao criar um plano novo, os lembretes do plano anterior da mesma moeda são
 *   copiados para ele, com a data no mês novo (o dia mantém-se; se o mês for
 *   mais curto, fica o último dia) e o estado «Não Pago»/«Não Recebido» (o do
 *   mês novo ainda está por pagar ou receber). Os que já não servem excluem-se.
 * - Um lembrete criado num plano que já não é o Ativo (o plano novo já existia) passa
 *   logo para o Ativo, com as mesmas regras (`passarLembreteParaPlanoAtivo`).
 * - «Adicionar aos Lembretes» (`adicionarLembreteDe`) cria o lembrete a partir de um
 *   gasto ou rendimento e fica ligado a ele; as cópias para o plano novo não, até se
 *   adicionar o registo desse mês, que aproveita a cópia em vez de criar outra.
 * - Um lembrete de gasto inserido à mão (ou uma cópia) fica por pagar; ao passar a
 *   «Pago» com a conta escolhida, o servidor regista o gasto e liga-os
 *   (`ligarLembreteAoGasto`). Ligado, o estado do lembrete é sempre o do gasto
 *   (`acertarEstadoDoLembrete`): Efetuado = «Pago»; Pendente ou apagado = «Não Pago».
 * - Um lembrete de rendimento funciona da mesma forma ao passar a «Recebido»: o servidor
 *   regista o rendimento na conta de destino e liga-os (`ligarLembreteAoRendimento`).
 *   Ligado fica «Recebido»; apagado o rendimento, volta a «Não Recebido».
 */
import { normalizarTipoRendimento } from './regras-operacoes'
import { configRecurso, ErroRecurso, obterRecurso, type ContextoBD, type Linha } from './repositorio'

export const ERRO_LEMBRETE_PLANO = 'Escolhe o plano do lembrete.'
export const ERRO_LEMBRETE_DATA = 'Indica a data do lembrete.'
export const ERRO_LEMBRETE_EXISTE = 'Este registo já está nos lembretes.'

export const ERRO_LEMBRETE_PAGO = 'Este lembrete já está ligado a um gasto.'
export const ERRO_LEMBRETE_CONTA = 'Escolhe a conta onde o gasto é debitado.'
export const ERRO_LEMBRETE_RECEBIDO = 'Este lembrete já está ligado a um rendimento.'
export const ERRO_LEMBRETE_CONTA_DESTINO = 'Escolhe a conta onde o rendimento é creditado.'

const DATA = /^\d{4}-\d{2}-\d{2}$/

/** Valida o plano e a data e acerta a moeda pela do plano. */
export function normalizarLembrete(ctx: ContextoBD, corpo: Record<string, unknown>, atual: Linha | null): void {
  const mesAno = corpo.mes_ano ?? atual?.mes_ano
  const sigla = corpo.sigla_da_moeda ?? atual?.sigla_da_moeda
  const plano = ctx.consultar('SELECT moeda FROM Plano WHERE mes_ano = ? AND sigla_da_moeda = ?', [mesAno, sigla])[0]
  if (!plano) throw new ErroRecurso(ERRO_LEMBRETE_PLANO)
  if (corpo.mes_ano !== undefined || corpo.sigla_da_moeda !== undefined || corpo.moeda !== undefined) {
    corpo.moeda = plano.moeda
  }
  const data = corpo.data ?? atual?.data
  if (typeof data !== 'string' || !DATA.test(data) || Number.isNaN(Date.parse(data))) {
    throw new ErroRecurso(ERRO_LEMBRETE_DATA)
  }
}

/** Lembrete de rendimento: as mesmas regras e as do tipo/categoria do rendimento. */
export function normalizarLembreteRendimento(ctx: ContextoBD, corpo: Record<string, unknown>, atual: Linha | null): void {
  normalizarLembrete(ctx, corpo, atual)
  normalizarTipoRendimento(corpo, atual)
}

/** Colunas próprias de cada tabela de lembretes (as outras são comuns às duas). */
const TABELAS_LEMBRETES = [
  { tabela: 'Lembrete_Gasto', proprias: ['tipo_de_gasto', 'subtipo'] },
  { tabela: 'Lembrete_Rendimento', proprias: ['tipo_de_rendimento', 'categoria'] },
] as const

/** Recursos que se podem adicionar aos lembretes (`adicionarLembreteDe`). */
const ORIGENS_LEMBRETE = {
  gastos: { ...TABELAS_LEMBRETES[0], chave: 'id_gasto' },
  rendimentos: { ...TABELAS_LEMBRETES[1], chave: 'id_rendimento' },
} as const

/** Descrição para comparar lembretes (sem espaços à volta nem maiúsculas). */
const simples = (texto: unknown) => String(texto ?? '').trim().toLowerCase()

/**
 * Cria o lembrete de um gasto ou rendimento, ligado a ele, com os mesmos dados. Sem
 * data no registo usa o dia 1 do mês do plano (como o extrato). O que já aconteceu
 * fica «Pago»/«Recebido»; um gasto pendente, «Não Pago». Só um lembrete por registo.
 *
 * Se o plano já tiver um lembrete sem ligação igual (a cópia do plano anterior: mesma
 * descrição, tipo e subtipo/categoria), é esse que fica ligado e atualizado: não se duplica.
 */
export function adicionarLembreteDe(ctx: ContextoBD, recurso: string, id: unknown, autor = ''): Linha {
  if (recurso !== 'gastos' && recurso !== 'rendimentos') throw new ErroRecurso('Operação inválida.')
  const { tabela, proprias, chave } = ORIGENS_LEMBRETE[recurso]
  const registo = obterRecurso(ctx, configRecurso(recurso), String(id))
  if (ctx.consultar(`SELECT 1 FROM ${tabela} WHERE ${chave} = ?`, [registo[chave]]).length) {
    throw new ErroRecurso(ERRO_LEMBRETE_EXISTE)
  }
  const mesAno = String(registo.mes_ano)
  const estado = recurso === 'rendimentos' ? 'Recebido' : registo.estado === 'Pendente' ? 'Não Pago' : 'Pago'
  const data = registo.data || `${mesAno.slice(3, 7)}-${mesAno.slice(0, 2)}-01`
  const semLigacao = ctx
    .consultar(
      `SELECT id_lembrete, descricao FROM ${tabela}
        WHERE ${chave} IS NULL AND mes_ano = ? AND sigla_da_moeda = ? AND ${proprias.map((c) => `${c} IS ?`).join(' AND ')}
        ORDER BY data, id_lembrete`,
      [mesAno, registo.sigla_da_moeda, ...proprias.map((coluna) => registo[coluna] ?? null)],
    )
    .find((l) => simples(l.descricao) === simples(registo.descricao))
  if (semLigacao) {
    ctx.executar(`UPDATE ${tabela} SET valor = ?, data = ?, estado = ?, ${chave} = ? WHERE id_lembrete = ?`, [
      registo.valor,
      data,
      estado,
      registo[chave],
      semLigacao.id_lembrete,
    ])
  } else {
    ctx.executar(
      `INSERT INTO ${tabela} (mes_ano, moeda, sigla_da_moeda, ${proprias.join(', ')}, valor, descricao, data, estado, ${chave}, inserido_por, inserido_em)
       VALUES (?, ?, ?, ${proprias.map(() => '?').join(', ')}, ?, ?, ?, ?, ?, ?, datetime('now'))`,
      [
        mesAno,
        registo.moeda,
        registo.sigla_da_moeda,
        ...proprias.map((coluna) => registo[coluna] ?? null),
        registo.valor,
        registo.descricao,
        data,
        estado,
        registo[chave],
        autor || null,
      ],
    )
  }
  const lembrete = ctx.consultar(`SELECT * FROM ${tabela} WHERE ${chave} = ?`, [registo[chave]])[0]!
  // O que já existia (`semLigacao`) já passou para os planos seguintes.
  if (!semLigacao) passarLembreteParaPlanoAtivo(ctx, tabela, lembrete, autor)
  return lembrete
}

/** Corpo do gasto que paga um lembrete (com os dados dele, na conta e na data indicadas). */
export function gastoDoLembrete(lembrete: Linha, pagamento: PagamentoLembrete): Record<string, unknown> {
  return {
    mes_ano: lembrete.mes_ano,
    moeda: lembrete.moeda,
    sigla_da_moeda: lembrete.sigla_da_moeda,
    tipo_de_gasto: lembrete.tipo_de_gasto,
    subtipo: lembrete.subtipo,
    valor: lembrete.valor,
    descricao: lembrete.descricao,
    id_conta: pagamento.id_conta,
    data: pagamento.data || lembrete.data,
    estado: 'Efetuado',
  }
}

/** Corpo do rendimento de um lembrete recebido (na conta e na data indicadas). */
export function rendimentoDoLembrete(lembrete: Linha, pagamento: PagamentoLembrete): Record<string, unknown> {
  return {
    mes_ano: lembrete.mes_ano,
    moeda: lembrete.moeda,
    sigla_da_moeda: lembrete.sigla_da_moeda,
    tipo_de_rendimento: lembrete.tipo_de_rendimento,
    categoria: lembrete.categoria,
    valor: lembrete.valor,
    descricao: lembrete.descricao,
    id_conta: pagamento.id_conta,
    data: pagamento.data || lembrete.data,
  }
}

/** Conta a debitar (ou a creditar, nos rendimentos) e o dia (sem ele, a data do lembrete). */
export type PagamentoLembrete = { id_conta: number; data?: string }

/** Liga o lembrete ao gasto que o pagou, já «Pago». */
export function ligarLembreteAoGasto(ctx: ContextoBD, idLembrete: unknown, idGasto: unknown): void {
  ctx.executar("UPDATE Lembrete_Gasto SET id_gasto = ?, estado = 'Pago' WHERE id_lembrete = ?", [
    Number(idGasto),
    Number(idLembrete),
  ])
}

/** O lembrete ligado segue o estado do gasto (chamado ao editar e antes de apagar o gasto). */
export function acertarEstadoDoLembrete(ctx: ContextoBD, idGasto: unknown, estadoGasto: unknown): void {
  ctx.executar('UPDATE Lembrete_Gasto SET estado = ? WHERE id_gasto = ?', [
    estadoGasto === 'Efetuado' ? 'Pago' : 'Não Pago',
    Number(idGasto),
  ])
}

/** Liga o lembrete ao rendimento que o recebeu, já «Recebido». */
export function ligarLembreteAoRendimento(ctx: ContextoBD, idLembrete: unknown, idRendimento: unknown): void {
  ctx.executar("UPDATE Lembrete_Rendimento SET id_rendimento = ?, estado = 'Recebido' WHERE id_lembrete = ?", [
    Number(idRendimento),
    Number(idLembrete),
  ])
}

/** Antes de apagar um rendimento: o lembrete ligado volta a estar por receber. */
export function reabrirLembreteDoRendimento(ctx: ContextoBD, idRendimento: unknown): void {
  ctx.executar("UPDATE Lembrete_Rendimento SET estado = 'Não Recebido' WHERE id_rendimento = ?", [Number(idRendimento)])
}

/** «MM-AAAA» -> número de meses (para comparar e somar meses). */
function meses(mesAno: string): number {
  return Number(mesAno.slice(3, 7)) * 12 + Number(mesAno.slice(0, 2)) - 1
}

/** Passa a data `AAAA-MM-DD` `n` meses para a frente (dia limitado ao fim do mês). */
export function somarMeses(data: string, n: number): string {
  const ano = Number(data.slice(0, 4))
  const mes = Number(data.slice(5, 7)) - 1 + n
  const dia = Number(data.slice(8, 10))
  const anoNovo = ano + Math.floor(mes / 12)
  const mesNovo = ((mes % 12) + 12) % 12
  const ultimo = new Date(Date.UTC(anoNovo, mesNovo + 1, 0)).getUTCDate()
  const dd = String(Math.min(dia, ultimo)).padStart(2, '0')
  return `${anoNovo}-${String(mesNovo + 1).padStart(2, '0')}-${dd}`
}

type TabelaLembretes = (typeof TABELAS_LEMBRETES)[number]

/** Copia o lembrete `l` para o plano `destino`: data no mês novo, estado por omissão e sem ligação. */
function copiarLembrete(
  ctx: ContextoBD,
  { tabela, proprias }: TabelaLembretes,
  l: Linha,
  destino: { mes_ano: string; moeda: unknown },
  autor: string,
): void {
  ctx.executar(
    `INSERT INTO ${tabela} (mes_ano, moeda, sigla_da_moeda, ${proprias.join(', ')}, valor, descricao, data, inserido_por, inserido_em)
     VALUES (?, ?, ?, ${proprias.map(() => '?').join(', ')}, ?, ?, ?, ?, datetime('now'))`,
    [
      destino.mes_ano,
      destino.moeda,
      l.sigla_da_moeda,
      ...proprias.map((coluna) => l[coluna] ?? null),
      l.valor,
      l.descricao,
      somarMeses(String(l.data), meses(destino.mes_ano) - meses(String(l.mes_ano))),
      autor || l.inserido_por || null,
    ],
  )
}

/**
 * Lembrete acabado de criar num plano anterior ao Ativo da mesma moeda: copia-o para o
 * Ativo, como se já existisse quando esse plano foi criado. Não duplica: se o Ativo já
 * tiver um igual (descrição, tipo e subtipo/categoria), não faz nada.
 */
export function passarLembreteParaPlanoAtivo(
  ctx: ContextoBD,
  tabela: TabelaLembretes['tabela'],
  lembrete: Linha,
  autor = '',
): void {
  const config = TABELAS_LEMBRETES.find((t) => t.tabela === tabela)!
  const ativo = ctx.consultar("SELECT mes_ano, moeda FROM Plano WHERE sigla_da_moeda = ? AND estado = 'Ativo'", [
    lembrete.sigla_da_moeda,
  ])[0] as { mes_ano: string; moeda: string } | undefined
  if (!ativo || meses(ativo.mes_ano) <= meses(String(lembrete.mes_ano))) return
  const jaTem = ctx
    .consultar(
      `SELECT descricao FROM ${tabela}
        WHERE mes_ano = ? AND sigla_da_moeda = ? AND ${config.proprias.map((c) => `${c} IS ?`).join(' AND ')}`,
      [ativo.mes_ano, lembrete.sigla_da_moeda, ...config.proprias.map((coluna) => lembrete[coluna] ?? null)],
    )
    .some((l) => simples(l.descricao) === simples(lembrete.descricao))
  if (!jaTem) copiarLembrete(ctx, config, lembrete, ativo, autor)
}

/**
 * Lembretes que ficaram presos num plano anterior: criados depois do plano Ativo
 * (`poupanca_inicial_em` é a hora em que ele foi criado), antes de o servidor os passar
 * logo para ele. Os mais antigos do que o plano já foram copiados ao criá-lo (e podem ter
 * sido excluídos de propósito). Devolve quantos copiou. Usado uma só vez por base
 * (`migrarLembretesPresos`).
 */
export function passarLembretesPresos(ctx: ContextoBD): number {
  const total = (tabela: string) => Number(ctx.consultar(`SELECT COUNT(*) AS n FROM ${tabela}`)[0]?.n ?? 0)
  let copiados = 0
  for (const { tabela } of TABELAS_LEMBRETES) {
    const antes = total(tabela)
    const presos = ctx.consultar(
      `SELECT l.* FROM ${tabela} l
         JOIN Plano p ON p.sigla_da_moeda = l.sigla_da_moeda AND p.estado = 'Ativo'
        WHERE l.mes_ano != p.mes_ano AND l.inserido_em >= p.poupanca_inicial_em
        ORDER BY substr(l.mes_ano, 4, 4) DESC, substr(l.mes_ano, 1, 2) DESC, l.data, l.id_lembrete`,
    )
    for (const l of presos) passarLembreteParaPlanoAtivo(ctx, tabela, l, String(l.inserido_por ?? ''))
    copiados += total(tabela) - antes
  }
  return copiados
}

/**
 * Copia para o plano `idPlano` («MM-AAAA|SIGLA», acabado de criar) os lembretes (de
 * gastos e de rendimentos) do plano anterior (por mês) da mesma moeda. Devolve quantos copiou.
 */
export function transferirLembretes(ctx: ContextoBD, idPlano: string, autor = ''): number {
  const [mesAno, sigla] = idPlano.split('|') as [string, string]
  const novo = meses(mesAno)
  const anteriores = (
    ctx.consultar('SELECT mes_ano FROM Plano WHERE sigla_da_moeda = ? AND mes_ano != ?', [sigla, mesAno]) as {
      mes_ano: string
    }[]
  )
    .map((p) => p.mes_ano)
    .filter((m) => meses(m) < novo)
    .sort((a, b) => meses(b) - meses(a))
  const anterior = anteriores[0]
  if (!anterior) return 0
  const plano = ctx.consultar('SELECT moeda FROM Plano WHERE mes_ano = ? AND sigla_da_moeda = ?', [mesAno, sigla])[0]
  let copiados = 0
  for (const config of TABELAS_LEMBRETES) {
    const lembretes = ctx.consultar(
      `SELECT * FROM ${config.tabela} WHERE mes_ano = ? AND sigla_da_moeda = ? ORDER BY data, id_lembrete`,
      [anterior, sigla],
    )
    for (const l of lembretes) copiarLembrete(ctx, config, l, { mes_ano: mesAno, moeda: plano?.moeda ?? l.moeda }, autor)
    copiados += lembretes.length
  }
  return copiados
}
