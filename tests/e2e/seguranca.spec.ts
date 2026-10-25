import { expect, test } from '@playwright/test'

test.describe('Segurança / encriptação (Fase 4)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('pm.desbloqueado', 'sim'))
  })

  test('definir, desbloquear, alterar e remover password', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    const resultado = await page.evaluate(async () => {
      const db = window.__db!

      const inicial = await db.estado()
      await db.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Conta',
      })

      await db.definirPassword('segredo123')
      const aposDefinir = await db.estado()

      await db.bloquear()

      let erroErrado = ''
      try {
        await db.desbloquear('errada')
      } catch (e) {
        erroErrado = (e as Error).message
      }

      await db.desbloquear('segredo123')
      const contas = await db.listar('contas')

      await db.alterarPassword('segredo123', 'nova123')

      await db.bloquear()
      await db.desbloquear('nova123')

      await db.removerPassword('nova123')
      const aposRemover = await db.estado()

      return {
        inicialEncriptada: inicial.encriptada,
        aposDefinirEncriptada: aposDefinir.encriptada,
        erroErrado,
        contas: contas.length,
        aposRemoverEncriptada: aposRemover.encriptada,
      }
    })

    expect(resultado.inicialEncriptada).toBe(false)
    expect(resultado.aposDefinirEncriptada).toBe(true)
    expect(resultado.erroErrado).toBe('Password incorreta.')
    expect(resultado.contas).toBe(1)
    expect(resultado.aposRemoverEncriptada).toBe(false)
  })

  test('a encriptação persiste entre recarregamentos', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    await page.evaluate(async () => {
      const db = window.__db!
      await db.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Conta',
      })
      await db.definirPassword('segredo123')
    })

    await page.reload()
    await page.waitForLoadState('networkidle')

    const depois = await page.evaluate(async () => {
      const db = window.__db!
      const e = await db.estado()
      let mensagem = ''
      try {
        await db.listar('contas') // sem desbloquear → deve falhar
      } catch (err) {
        mensagem = (err as Error).message
      }
      await db.desbloquear('segredo123')
      const contas = (await db.listar('contas')).length
      return { encriptada: e.encriptada, mensagem, contas }
    })

    expect(depois.encriptada).toBe(true)
    expect(depois.mensagem).toBe('Base de dados bloqueada. Desbloqueia primeiro.')
    expect(depois.contas).toBe(1)
  })
})
