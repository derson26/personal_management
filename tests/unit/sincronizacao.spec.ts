import { beforeEach, describe, expect, it } from 'vitest'
import initSqlJs from 'sql.js'
import type { SqlJsStatic } from 'sql.js'
import { SCHEMA_SQL } from '../../app/db/schema'
import { criarContextoSqlJs } from '../../app/db/contexto-sqljs'
import { aplicarEventos, reconstruirHistorico } from '../../app/db/sincronizacao'
import { configRecurso, criarRecurso, listarRecurso, type ContextoBD } from '../../app/db/repositorio'

let SQL: SqlJsStatic
let ctx: ContextoBD

beforeEach(async () => {
  SQL = await initSqlJs()
  const db = new SQL.Database()
  db.run(SCHEMA_SQL)
  db.run('PRAGMA foreign_keys = ON')
  ctx = criarContextoSqlJs(db)
})

function contaBase(nome = 'Conta Sincronizada') {
  return {
    moeda: 'Euro',
    sigla_da_moeda: 'EUR',
    tipo_de_conta: 'Ordem',
    subtipo_de_conta: null,
    iban_id: 'PT50',
    valor: 100000,
    valor_investido: 0,
    valor_atual: 0,
    nome,
    id_conta_mae: null,
  }
}

describe('sincronização (fusão de eventos)', () => {
  it('aplica um evento "criar" preservando o ID original', () => {
    aplicarEventos(ctx, [
      {
        tipo: 'criar',
        recurso: 'contas',
        chave: '5',
        dados: JSON.stringify({ id_conta: 5, ...contaBase() }),
      } as never,
    ])

    const contas = listarRecurso(ctx, configRecurso('contas'), {})
    expect(contas).toHaveLength(1)
    expect(contas[0].id_conta).toBe(5)
    expect(contas[0].nome).toBe('Conta Sincronizada')
  })

  it('aplica "atualizar" e "remover"', () => {
    const criada = criarRecurso(ctx, configRecurso('contas'), contaBase('Original'))

    aplicarEventos(ctx, [
      {
        tipo: 'atualizar',
        recurso: 'contas',
        chave: String(criada.id_conta),
        dados: JSON.stringify({ nome: 'Renomeada' }),
      } as never,
    ])
    expect(listarRecurso(ctx, configRecurso('contas'), {})[0].nome).toBe('Renomeada')

    aplicarEventos(ctx, [
      {
        tipo: 'remover',
        recurso: 'contas',
        chave: String(criada.id_conta),
        dados: '{}',
      } as never,
    ])
    expect(listarRecurso(ctx, configRecurso('contas'), {})).toHaveLength(0)
  })

  it('não regista eventos novos ao aplicar (não entra em loop)', () => {
    aplicarEventos(ctx, [
      {
        tipo: 'criar',
        recurso: 'contas',
        chave: '1',
        dados: JSON.stringify({ id_conta: 1, ...contaBase() }),
      } as never,
    ])

    // A fusão não deve ter criado eventos de sincronização adicionais.
    const eventos = ctx.consultar('SELECT COUNT(*) AS n FROM Evento')
    expect(Number(eventos[0].n)).toBe(0)
  })

  it('ignora duplicados no "criar" (INSERT OR IGNORE)', () => {
    const evento = {
      tipo: 'criar',
      recurso: 'contas',
      chave: '5',
      dados: JSON.stringify({ id_conta: 5, ...contaBase() }),
    } as never

    aplicarEventos(ctx, [evento])
    aplicarEventos(ctx, [evento])

    expect(listarRecurso(ctx, configRecurso('contas'), {})).toHaveLength(1)
  })

  it('não falha ao atualizar/remover registos inexistentes', () => {
    expect(() =>
      aplicarEventos(ctx, [
        { tipo: 'atualizar', recurso: 'contas', chave: '999', dados: JSON.stringify({ nome: 'X' }) } as never,
        { tipo: 'remover', recurso: 'contas', chave: '999', dados: '{}' } as never,
      ]),
    ).not.toThrow()
  })

  it('não bloqueia a sincronização com "atualizar"/"remover" de registos inexistentes (com id_evento)', () => {
    // Um "atualizar"/"remover" cujo registo nunca chegou a ser criado é um no-op:
    // não deve lançar (e travar a sincronização), mas fica registado para
    // encaminhamento aos restantes pares.
    aplicarEventos(ctx, [
      {
        id_evento: 700_001,
        tipo: 'atualizar',
        recurso: 'contas',
        chave: '999',
        dados: JSON.stringify({ nome: 'X' }),
      } as never,
      {
        id_evento: 700_002,
        tipo: 'remover',
        recurso: 'contas',
        chave: '999',
        dados: '{}',
      } as never,
    ])

    const registados = ctx.consultar('SELECT id_evento FROM Evento ORDER BY id_evento')
    expect(registados.map((r) => Number(r.id_evento))).toEqual([700_001, 700_002])
    expect(listarRecurso(ctx, configRecurso('contas'), {})).toHaveLength(0)
  })

  it('funde planos de meses diferentes sem erro de "data anterior" (merge)', () => {
    // Dois dispositivos criaram planos de meses diferentes. A fusão deve unir
    // ambos (a regra de data anterior é do frontend, não da BD) — sem bloquear.
    aplicarEventos(ctx, [
      {
        id_evento: 1_000_001,
        tipo: 'criar',
        recurso: 'planos',
        chave: '12-2026',
        dados: JSON.stringify({ mes_ano: '12-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
      {
        id_evento: 2_000_001,
        tipo: 'criar',
        recurso: 'planos',
        chave: '11-2026',
        dados: JSON.stringify({ mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
    ])

    const planos = listarRecurso(ctx, configRecurso('planos'), {})
    expect(planos).toHaveLength(2)
    expect(planos.map((p) => p.mes_ano).sort()).toEqual(['11-2026', '12-2026'])
  })

  it('funde planos e percentagens de dois dispositivos sem perder nenhum', () => {
    // Dispositivo A: plano 10-2026 + percentagem.
    aplicarEventos(ctx, [
      {
        id_evento: 1_000_001,
        tipo: 'criar',
        recurso: 'planos',
        chave: '10-2026',
        dados: JSON.stringify({ mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
      {
        id_evento: 1_000_002,
        tipo: 'criar',
        recurso: 'percentagens-plano',
        chave: '1000001',
        dados: JSON.stringify({
          id_percentagem_plano: 1_000_001,
          mes_ano: '10-2026',
          percentagem_lazer: 30,
          percentagem_poupanca: 20,
          percentagem_necessidade: 50,
          reforco_lazer: 0,
          reforco_poupanca: 0,
          reforco_necessidade: 0,
        }),
      } as never,
    ])

    // Dispositivo B: plano 11-2026 + percentagem.
    aplicarEventos(ctx, [
      {
        id_evento: 2_000_001,
        tipo: 'criar',
        recurso: 'planos',
        chave: '11-2026',
        dados: JSON.stringify({ mes_ano: '11-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
      {
        id_evento: 2_000_002,
        tipo: 'criar',
        recurso: 'percentagens-plano',
        chave: '2000001',
        dados: JSON.stringify({
          id_percentagem_plano: 2_000_001,
          mes_ano: '11-2026',
          percentagem_lazer: 40,
          percentagem_poupanca: 30,
          percentagem_necessidade: 30,
          reforco_lazer: 0,
          reforco_poupanca: 0,
          reforco_necessidade: 0,
        }),
      } as never,
    ])

    const planos = listarRecurso(ctx, configRecurso('planos'), {})
    expect(planos).toHaveLength(2)

    const pp = ctx.consultar('SELECT mes_ano FROM Percentagem_Plano ORDER BY mes_ano')
    expect(pp.map((r) => r.mes_ano)).toEqual(['10-2026', '11-2026'])
  })

  it('salta eventos já aplicados (dedup por id_evento)', () => {
    const eventos = [
      {
        id_evento: 1,
        tipo: 'criar',
        recurso: 'contas',
        chave: '5',
        dados: JSON.stringify({ id_conta: 5, ...contaBase() }),
      } as never,
      {
        id_evento: 2,
        tipo: 'criar',
        recurso: 'contas',
        chave: '6',
        dados: JSON.stringify({ id_conta: 6, ...contaBase('Segunda') }),
      } as never,
    ]

    aplicarEventos(ctx, eventos)
    expect(listarRecurso(ctx, configRecurso('contas'), {})).toHaveLength(2)

    // Os eventos ficaram registados para encaminhamento.
    expect(Number(ctx.consultar('SELECT COUNT(*) AS n FROM Evento')[0].n)).toBe(2)

    // Reaplicar os mesmos eventos não duplica nem falha.
    aplicarEventos(ctx, eventos)
    expect(listarRecurso(ctx, configRecurso('contas'), {})).toHaveLength(2)
    expect(Number(ctx.consultar('SELECT COUNT(*) AS n FROM Evento')[0].n)).toBe(2)
  })

  it('não reconverte as percentagens do plano ao aplicar "criar" (valores chegam em %)', () => {
    // A Percentagem_Plano referencia o Plano pelo mes_ano, por isso cria-o primeiro.
    criarRecurso(ctx, configRecurso('planos'), { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })

    aplicarEventos(ctx, [
      {
        tipo: 'criar',
        recurso: 'percentagens-plano',
        chave: '7',
        dados: JSON.stringify({
          id_percentagem_plano: 7,
          mes_ano: '10-2026',
          percentagem_lazer: 50,
          percentagem_poupanca: 30,
          percentagem_necessidade: 20,
          reforco_lazer: 0,
          reforco_poupanca: 0,
          reforco_necessidade: 0,
        }),
      } as never,
    ])

    // O trigger converte % → decimal apenas uma vez.
    const linha = ctx.consultar('SELECT * FROM Percentagem_Plano WHERE id_percentagem_plano = 7')[0]
    expect(Number(linha.percentagem_lazer)).toBeCloseTo(0.5)
    expect(Number(linha.percentagem_poupanca)).toBeCloseTo(0.3)
    expect(Number(linha.percentagem_necessidade)).toBeCloseTo(0.2)
  })

  it('aplica "criar" do plano e das percentagens na ordem certa (FK satisfeita)', () => {
    aplicarEventos(ctx, [
      {
        id_evento: 1_000_001,
        tipo: 'criar',
        recurso: 'planos',
        chave: '10-2026',
        dados: JSON.stringify({ mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
      {
        id_evento: 1_000_002,
        tipo: 'criar',
        recurso: 'percentagens-plano',
        chave: '2',
        dados: JSON.stringify({
          id_percentagem_plano: 2,
          mes_ano: '10-2026',
          percentagem_lazer: 50,
          percentagem_poupanca: 30,
          percentagem_necessidade: 20,
          reforco_lazer: 0,
          reforco_poupanca: 0,
          reforco_necessidade: 0,
        }),
      } as never,
    ])

    const planos = listarRecurso(ctx, configRecurso('planos'), {})
    expect(planos).toHaveLength(1)

    const pp = ctx.consultar('SELECT * FROM Percentagem_Plano WHERE mes_ano = ?', ['10-2026'])
    expect(pp).toHaveLength(1)
    expect(Number(pp[0].percentagem_lazer)).toBeCloseTo(0.5)
    expect(Number(pp[0].percentagem_poupanca)).toBeCloseTo(0.3)
    expect(Number(pp[0].percentagem_necessidade)).toBeCloseTo(0.2)
  })

  it('regista eventos recebidos para encaminhar a outros pares', () => {
    aplicarEventos(ctx, [
      {
        id_evento: 9_000_001,
        tipo: 'criar',
        recurso: 'contas',
        chave: '9',
        dados: JSON.stringify({ id_conta: 9, ...contaBase('De outro dispositivo') }),
      } as never,
    ])

    // O evento recebido fica no log local para ser encaminhado aos restantes pares.
    const registados = ctx.consultar('SELECT id_evento, tipo, recurso FROM Evento ORDER BY id_evento')
    expect(registados).toHaveLength(1)
    expect(Number(registados[0].id_evento)).toBe(9_000_001)
  })

  it('funde dados de dois dispositivos sem perder nenhum (merge)', () => {
    // Dispositivo A (offset 1 000 000): cria uma conta.
    aplicarEventos(ctx, [
      {
        id_evento: 1_000_001,
        tipo: 'criar',
        recurso: 'contas',
        chave: '1000001',
        dados: JSON.stringify({ id_conta: 1_000_001, ...contaBase('Conta A') }),
      } as never,
    ])

    // Dispositivo B (offset 2 000 000): cria outra conta.
    aplicarEventos(ctx, [
      {
        id_evento: 2_000_001,
        tipo: 'criar',
        recurso: 'contas',
        chave: '2000001',
        dados: JSON.stringify({ id_conta: 2_000_001, ...contaBase('Conta B') }),
      } as never,
    ])

    // Merge: ambas coexistem (nenhuma foi sobrescrita pela outra).
    const contas = listarRecurso(ctx, configRecurso('contas'), {})
    expect(contas).toHaveLength(2)
    expect(contas.map((c) => c.nome).sort()).toEqual(['Conta A', 'Conta B'])
  })

  it('devolve quantos eventos aplicou (0 ao reaplicar — idempotente)', () => {
    const evento = {
      id_evento: 3_000_001,
      tipo: 'criar',
      recurso: 'contas',
      chave: '3000001',
      dados: JSON.stringify({ id_conta: 3_000_001, ...contaBase('Conta C') }),
    } as never

    expect(aplicarEventos(ctx, [evento])).toBe(1)
    expect(aplicarEventos(ctx, [evento])).toBe(0)

    expect(listarRecurso(ctx, configRecurso('contas'), {})).toHaveLength(1)
  })

  it('adia eventos que dependem de outros ainda não aplicados (Poupança antes da Ordem)', () => {
    // A Poupança referencia a conta à Ordem 5, que chega DEPOIS no lote — a
    // trigger recusaria a inserção; a fusão deve adiá-la e aplicá-la a seguir.
    aplicarEventos(ctx, [
      {
        id_evento: 1_000_001,
        tipo: 'criar',
        recurso: 'contas',
        chave: '6',
        dados: JSON.stringify({
          id_conta: 6,
          ...contaBase('Poupança'),
          tipo_de_conta: 'Poupança',
          subtipo_de_conta: 'Poupança Normal',
          id_conta_mae: 5,
        }),
      } as never,
      {
        id_evento: 1_000_002,
        tipo: 'criar',
        recurso: 'contas',
        chave: '5',
        dados: JSON.stringify({ id_conta: 5, ...contaBase('Ordem') }),
      } as never,
    ])

    const contas = listarRecurso(ctx, configRecurso('contas'), {})
    expect(contas).toHaveLength(2)

    const poupanca = contas.find((c) => c.id_conta === 6)
    expect(poupanca).toBeDefined()
    expect(poupanca.id_conta_mae).toBe(5)
  })

  it('adia atualizações que chegam antes do "criar" correspondente (não perde a atualização)', () => {
    // O "atualizar" (renomear) chega ANTES do "criar" da conta — deve ser
    // adiado e aplicado depois, preservando a alteração (sem a perder em 404).
    aplicarEventos(ctx, [
      {
        id_evento: 2_000_001,
        tipo: 'atualizar',
        recurso: 'contas',
        chave: '5',
        dados: JSON.stringify({ nome: 'Renomeada' }),
      } as never,
      {
        id_evento: 2_000_002,
        tipo: 'criar',
        recurso: 'contas',
        chave: '5',
        dados: JSON.stringify({ id_conta: 5, ...contaBase('Original') }),
      } as never,
    ])

    const contas = listarRecurso(ctx, configRecurso('contas'), {})
    expect(contas).toHaveLength(1)
    expect(contas[0].nome).toBe('Renomeada')
  })

  it('um "remover" novo (não reentregue) apaga o plano, mesmo que o "criar" já aplicado volte a ser entregue', () => {
    // O dispositivo criou o plano localmente (evento já aplicado).
    aplicarEventos(ctx, [
      {
        id_evento: 500_001,
        tipo: 'criar',
        recurso: 'planos',
        chave: '10-2026',
        dados: JSON.stringify({ mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
    ])
    expect(listarRecurso(ctx, configRecurso('planos'), {})).toHaveLength(1)

    // Chega um "remover" de outro dispositivo (evento NOVO, nunca aplicado) e o
    // próprio "criar" (já aplicado) volta a ser entregue no mesmo lote. O "remover"
    // tem de apagar o plano; o "criar" reentregue é idempotente (não ressuscita).
    aplicarEventos(ctx, [
      {
        id_evento: 100_001,
        tipo: 'remover',
        recurso: 'planos',
        chave: '10-2026',
        dados: '{}',
      } as never,
      {
        id_evento: 500_001,
        tipo: 'criar',
        recurso: 'planos',
        chave: '10-2026',
        dados: JSON.stringify({ mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
    ])

    const planos = listarRecurso(ctx, configRecurso('planos'), {})
    expect(planos).toHaveLength(0)
  })

  it('um "remover" de plano já aplicado (reentregue) não apaga o plano recriado entretanto', () => {
    // Dispositivo A: cria plano + percentagem + rendimento e depois apaga o plano.
    aplicarEventos(ctx, [
      {
        id_evento: 100_001,
        tipo: 'criar',
        recurso: 'planos',
        chave: '10-2026',
        dados: JSON.stringify({ mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
      {
        id_evento: 100_002,
        tipo: 'criar',
        recurso: 'percentagens-plano',
        chave: '1000001',
        dados: JSON.stringify({
          id_percentagem_plano: 1_000_001,
          mes_ano: '10-2026',
          percentagem_lazer: 30,
          percentagem_poupanca: 20,
          percentagem_necessidade: 50,
          reforco_lazer: 0,
          reforco_poupanca: 0,
          reforco_necessidade: 0,
        }),
      } as never,
    ])
    aplicarEventos(ctx, [
      { id_evento: 100_003, tipo: 'remover', recurso: 'planos', chave: '10-2026', dados: '{}' } as never,
    ])
    expect(listarRecurso(ctx, configRecurso('planos'), {})).toHaveLength(0)

    // Dispositivo B recria o mesmo plano (outro offset) com novas percentagens.
    aplicarEventos(ctx, [
      {
        id_evento: 500_001,
        tipo: 'criar',
        recurso: 'planos',
        chave: '10-2026',
        dados: JSON.stringify({ mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
      {
        id_evento: 500_002,
        tipo: 'criar',
        recurso: 'percentagens-plano',
        chave: '2000001',
        dados: JSON.stringify({
          id_percentagem_plano: 2_000_001,
          mes_ano: '10-2026',
          percentagem_lazer: 40,
          percentagem_poupanca: 30,
          percentagem_necessidade: 30,
          reforco_lazer: 0,
          reforco_poupanca: 0,
          reforco_necessidade: 0,
        }),
      } as never,
    ])

    // Re-pull (epoch reset): o "remover" antigo de A volta a ser entregue. Como já
    // foi aplicado (jaExiste), tem de ser ignorado e NÃO apagar o que B recriou.
    aplicarEventos(ctx, [
      { id_evento: 100_003, tipo: 'remover', recurso: 'planos', chave: '10-2026', dados: '{}' } as never,
    ])

    expect(listarRecurso(ctx, configRecurso('planos'), {})).toHaveLength(1)
    expect(listarRecurso(ctx, configRecurso('percentagens-plano'), {})).toHaveLength(1)
  })

  it('não recria um registo apagado quando o "criar" é adiado por FK e o "remover" chega fora de ordem', () => {
    // Reenvio fora de ordem (epoch): o "criar" e o "remover" do rendimento chegam
    // antes do plano/conta que referenciam. O "remover" tem de ser adiado com o
    // "criar", para o ciclo criar→remover terminar em "removido" (e não recriar).
    aplicarEventos(ctx, [
      {
        id_evento: 500_001,
        tipo: 'criar',
        recurso: 'rendimentos',
        chave: '7',
        dados: JSON.stringify({
          id_rendimento: 7,
          mes_ano: '10-2026',
          id_conta: 1,
          moeda: 'Euro',
          sigla_da_moeda: 'EUR',
          tipo_de_rendimento: 'Salario',
          valor: 100000,
          descricao: 'Salário',
          data: '2026-10-01',
        }),
      } as never,
      {
        id_evento: 500_002,
        tipo: 'remover',
        recurso: 'rendimentos',
        chave: '7',
        dados: '{}',
      } as never,
      {
        id_evento: 100_001,
        tipo: 'criar',
        recurso: 'planos',
        chave: '10-2026',
        dados: JSON.stringify({ mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
      {
        id_evento: 100_002,
        tipo: 'criar',
        recurso: 'contas',
        chave: '1',
        dados: JSON.stringify({ id_conta: 1, ...contaBase() }),
      } as never,
    ])

    const rendimentos = listarRecurso(ctx, configRecurso('rendimentos'), {})
    expect(rendimentos).toHaveLength(0)
  })

  it('não recria um desafio apagado quando o "remover" chega antes do "criar" (fora de ordem)', () => {
    // O desafio não tem FK, mas o "remover" pode chegar antes do "criar" entre
    // dispositivos (reenvio fora de ordem). Deve ser adiado e o desafio removido.
    aplicarEventos(ctx, [
      {
        id_evento: 200_001,
        tipo: 'remover',
        recurso: 'desafios',
        chave: '9',
        dados: '{}',
      } as never,
      {
        id_evento: 100_001,
        tipo: 'criar',
        recurso: 'desafios',
        chave: '9',
        dados: JSON.stringify({
          id_desafio: 9,
          moeda: 'Euro',
          sigla_da_moeda: 'EUR',
          percentagem: 10,
          data_fim: '2030-12-31',
          valor_base: 0,
          duracao: 0,
          valor_retorno: 0,
          total_vencimento: 0,
        }),
      } as never,
    ])

    const desafios = listarRecurso(ctx, configRecurso('desafios'), {})
    expect(desafios).toHaveLength(0)
  })

  it('ordena por relógio lógico (relogio), não pela ordem de chegada', () => {
    // Dois dispositivos em conflito sobre o mesmo plano: um cria (relogio 1),
    // outro apaga (relogio 2). O "remover" é mais recente no relógio lógico e
    // tem de vencer, mesmo que chegue no meio do lote.
    aplicarEventos(ctx, [
      {
        id_evento: 500_001,
        relogio: 1,
        tipo: 'criar',
        recurso: 'planos',
        chave: '10-2026',
        dados: JSON.stringify({ mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
      {
        id_evento: 100_002,
        relogio: 2,
        tipo: 'remover',
        recurso: 'planos',
        chave: '10-2026',
        dados: '{}',
      } as never,
      {
        id_evento: 100_001,
        relogio: 1,
        tipo: 'criar',
        recurso: 'planos',
        chave: '10-2026',
        dados: JSON.stringify({ mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
    ])

    // O "remover" (relogio 2) vence, mesmo que o "criar" (relogio 1) chegue depois.
    expect(listarRecurso(ctx, configRecurso('planos'), {})).toHaveLength(0)
  })

  it('reconstrói planos/percentagens/rendimentos a partir do histórico (ignora "remover")', () => {
    // Dispositivo A: cria plano + percentagem + rendimento e depois apaga o plano
    // (cascata apaga percentagem e rendimento).
    aplicarEventos(ctx, [
      {
        id_evento: 100_001,
        relogio: 1,
        tipo: 'criar',
        recurso: 'planos',
        chave: '10-2026',
        dados: JSON.stringify({ mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
      {
        id_evento: 100_002,
        relogio: 2,
        tipo: 'criar',
        recurso: 'percentagens-plano',
        chave: '1',
        dados: JSON.stringify({
          id_percentagem_plano: 1,
          mes_ano: '10-2026',
          percentagem_lazer: 30,
          percentagem_poupanca: 20,
          percentagem_necessidade: 50,
          reforco_lazer: 0,
          reforco_poupanca: 0,
          reforco_necessidade: 0,
        }),
      } as never,
      {
        id_evento: 100_003,
        relogio: 3,
        tipo: 'remover',
        recurso: 'planos',
        chave: '10-2026',
        dados: '{}',
      } as never,
    ])

    expect(listarRecurso(ctx, configRecurso('planos'), {})).toHaveLength(0)
    expect(listarRecurso(ctx, configRecurso('percentagens-plano'), {})).toHaveLength(0)

    // Recuperação: reaplica "criar" ignorando o "remover".
    const aplicados = reconstruirHistorico(ctx, ['planos', 'percentagens-plano'])
    expect(aplicados).toBe(2)

    expect(listarRecurso(ctx, configRecurso('planos'), {})).toHaveLength(1)
    const pp = listarRecurso(ctx, configRecurso('percentagens-plano'), {})
    expect(pp).toHaveLength(1)
    expect(Number(pp[0].percentagem_lazer)).toBeCloseTo(0.3)
  })

  it('reconstrói rendimentos apagados recriando o movimento derivado e o saldo', () => {
    // Conta + plano + rendimento, tudo sincronizado.
    aplicarEventos(ctx, [
      {
        id_evento: 100_000,
        relogio: 1,
        tipo: 'criar',
        recurso: 'contas',
        chave: '1',
        dados: JSON.stringify({
          id_conta: 1,
          moeda: 'Euro',
          sigla_da_moeda: 'EUR',
          tipo_de_conta: 'Ordem',
          subtipo_de_conta: null,
          iban_id: 'PT50',
          valor: 0,
          valor_investido: 0,
          valor_atual: 0,
          nome: 'Conta',
          id_conta_mae: null,
        }),
      } as never,
      {
        id_evento: 100_001,
        relogio: 2,
        tipo: 'criar',
        recurso: 'planos',
        chave: '10-2026',
        dados: JSON.stringify({ mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' }),
      } as never,
      {
        id_evento: 100_002,
        relogio: 3,
        tipo: 'criar',
        recurso: 'rendimentos',
        chave: '1',
        dados: JSON.stringify({
          id_rendimento: 1,
          mes_ano: '10-2026',
          id_conta: 1,
          moeda: 'Euro',
          sigla_da_moeda: 'EUR',
          tipo_de_rendimento: 'Salario',
          valor: 100000,
          descricao: 'Salário',
          data: '2026-10-01',
        }),
      } as never,
      {
        id_evento: 100_003,
        relogio: 4,
        tipo: 'remover',
        recurso: 'planos',
        chave: '10-2026',
        dados: '{}',
      } as never,
    ])

    // O apagar do plano levou o rendimento (cascata) e reverteu o saldo.
    expect(listarRecurso(ctx, configRecurso('rendimentos'), {})).toHaveLength(0)
    expect(Number(ctx.consultar('SELECT valor FROM Conta WHERE id_conta = 1')[0].valor)).toBe(0)

    // Recuperação: reaplica criar do plano e do rendimento (ignora o remover).
    reconstruirHistorico(ctx, ['planos', 'rendimentos'])

    expect(listarRecurso(ctx, configRecurso('rendimentos'), {})).toHaveLength(1)
    // O trigger recriou o movimento derivado e voltou a creditar o saldo.
    expect(Number(ctx.consultar('SELECT valor FROM Conta WHERE id_conta = 1')[0].valor)).toBe(100000)
  })
})
