import { expect, test } from './ajudantes'

const CONTA = { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', valor: 100000 }

test.describe('Backup', () => {
  test('descarrega a base do espaço e restaura-a a partir do ficheiro', async ({ page }) => {
    const resultado = await page.evaluate(async (conta) => {
      const db = window.__db!
      await db.criar('contas', { ...conta, nome: 'Antes do backup' })
      const backup = await db.exportar()
      const cabecalho = new TextDecoder().decode(backup.slice(0, 15))
      await db.criar('contas', { ...conta, nome: 'Depois do backup' })
      const restaurado = await db.restaurar(backup)
      const nomes = (await db.listar('contas')).map((c) => c.nome)
      return { cabecalho, contas: restaurado.contas, nomes }
    }, CONTA)
    expect(resultado.cabecalho).toBe('SQLite format 3')
    expect(resultado.contas).toBe(1)
    expect(resultado.nomes).toEqual(['Antes do backup'])
  })

  test('restaurar recusa um ficheiro que não é uma cópia desta app', async ({ page }) => {
    const mensagem = await page.evaluate(async () => {
      try {
        await window.__db!.restaurar(new TextEncoder().encode('isto não é uma base de dados'))
        return ''
      } catch (e) {
        return (e as Error).message
      }
    })
    expect(mensagem).toContain('SQLite')
  })

  test('o servidor guarda cópias automáticas e permite restaurá-las', async ({ page }) => {
    const resultado = await page.evaluate(async (conta) => {
      const db = window.__db!
      await db.criar('contas', { ...conta, nome: 'Guardada' })
      const backups = await db.listarBackups()
      await db.apagar()
      const depoisDeApagar = (await db.listar('contas')).length
      await db.restaurarBackup(backups[0]!.id)
      return { backups: backups.length, depoisDeApagar, nomes: (await db.listar('contas')).map((c) => c.nome) }
    }, CONTA)
    expect(resultado.backups).toBeGreaterThan(0)
    expect(resultado.depoisDeApagar).toBe(0)
    expect(resultado.nomes).toEqual(['Guardada'])
  })

  test('zerar as contas (só nome/IBAN) pela página de Backup', async ({ page }) => {
    await page.evaluate(async (conta) => {
      const db = window.__db!
      const c = await db.criar('contas', { ...conta, nome: 'Conta Zerada' })
      await db.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
      // O gasto tem de caber no plano: 10 € de reforço em Lazer.
      await db.criar('percentagens-plano', {
        mes_ano: '10-2026',
        sigla_da_moeda: 'EUR',
        percentagem_necessidade: 50,
        percentagem_lazer: 30,
        percentagem_poupanca: 20,
        reforco_lazer: 1000,
      })
      await db.criar('gastos', {
        mes_ano: '10-2026',
        id_conta: c.id_conta,
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_gasto: 'Lazer',
        subtipo: 'Outros',
        valor: 500,
        descricao: 'Café',
      })
    }, CONTA)

    await page.goto('/backup')
    await page.click('button:has-text("Apagar mas manter dados da conta bancária")')
    await page.click('button:has-text("Zerar as contas")')
    await page.click('.modal button:has-text("Confirmar")')

    await expect
      .poll(async () =>
        page.evaluate(async () => {
          const contas = await window.__db!.listar('contas')
          const gastos = await window.__db!.listar('gastos')
          return { contas: contas.map((c) => [c.nome, c.valor]), gastos: gastos.length }
        }),
      )
      .toEqual({ contas: [['Conta Zerada', 0]], gastos: 0 })
  })
})
