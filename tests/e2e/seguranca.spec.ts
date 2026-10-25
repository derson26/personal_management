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

      const definida = await db.definirPassword('123456')
      const aposDefinir = await db.estado()

      await db.bloquear()

      let erroErrado = ''
      try {
        await db.desbloquear('000000')
      } catch (e) {
        erroErrado = (e as Error).message
      }

      await db.desbloquear('123456')
      const contas = await db.listar('contas')

      await db.alterarPassword('123456', '654321')

      await db.bloquear()
      await db.desbloquear('654321')

      await db.removerPassword('654321')
      const aposRemover = await db.estado()

      return {
        inicialEncriptada: inicial.encriptada,
        aposDefinirEncriptada: aposDefinir.encriptada,
        erroErrado,
        contas: contas.length,
        aposRemoverEncriptada: aposRemover.encriptada,
        chaveRecuperacao: definida.chaveRecuperacao,
      }
    })

    expect(resultado.inicialEncriptada).toBe(false)
    expect(resultado.aposDefinirEncriptada).toBe(true)
    expect(resultado.erroErrado).toBe('PIN incorreto.')
    expect(resultado.contas).toBe(1)
    expect(resultado.aposRemoverEncriptada).toBe(false)
    expect(resultado.chaveRecuperacao).toMatch(/^[0-9a-f]{32}$/)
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
      await db.definirPassword('123456')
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
      await db.desbloquear('123456')
      const contas = (await db.listar('contas')).length
      return { encriptada: e.encriptada, mensagem, contas }
    })

    expect(depois.encriptada).toBe(true)
    expect(depois.mensagem).toBe('Base de dados bloqueada. Desbloqueia primeiro.')
    expect(depois.contas).toBe(1)
  })

  test('guarda e lê o email de recuperação (persiste entre recarregamentos)', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    const antes = await page.evaluate(async () => {
      const db = window.__db!
      const vazio = await db.obterEmail()
      await db.definirEmail('recuperacao@exemplo.com')
      const guardado = await db.obterEmail()
      return { vazio, guardado }
    })

    expect(antes.vazio).toBeNull()
    expect(antes.guardado).toBe('recuperacao@exemplo.com')

    await page.reload()
    await page.waitForLoadState('networkidle')

    const depois = await page.evaluate(async () => await window.__db!.obterEmail())
    expect(depois).toBe('recuperacao@exemplo.com')
  })

  test('recupera com a chave de recuperação e define um PIN novo', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    const resultado = await page.evaluate(async () => {
      const db = window.__db!
      await db.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Conta',
      })
      const { chaveRecuperacao } = await db.definirPassword('123456')

      await db.bloquear()

      // recupera com a chave válida e define um PIN novo
      await db.recuperar(chaveRecuperacao)
      await db.definirPinNovo('999999')

      await db.bloquear()
      let erroAntigo = ''
      try {
        await db.desbloquear('123456')
      } catch (e) {
        erroAntigo = (e as Error).message
      }
      await db.desbloquear('999999')
      const contas = (await db.listar('contas')).length

      // chave de recuperação inválida falha
      let erroChave = ''
      try {
        await db.recuperar('0'.repeat(32))
      } catch (e) {
        erroChave = (e as Error).message
      }

      return { contas, erroAntigo, erroChave }
    })

    expect(resultado.contas).toBe(1)
    expect(resultado.erroAntigo).toBe('PIN incorreto.')
    expect(resultado.erroChave).toBe('Chave de recuperação inválida.')
  })
})
