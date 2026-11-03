import { expect, test } from '@playwright/test'

test.describe('Backup / reset locais (Fase 3)', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem('pm.desbloqueado', 'sim'))
  })

  test('exportar, restaurar e apagar via worker', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    // Cria uma conta e exporta.
    const exportado = await page.evaluate(async () => {
      const db = window.__db!
      await db.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Original',
      })
      const bytes = await db.exportar()
      return Array.from(bytes) // serializável
    })

    expect(exportado.length).toBeGreaterThan(16)

    // Restaura o backup exportado.
    const restaurado = await page.evaluate(async (bytesArray) => {
      const db = window.__db!
      return await db.restaurar(new Uint8Array(bytesArray))
    }, exportado)

    expect(restaurado.contas).toBe(1)

    // Apaga a base de dados.
    const aposApagar = await page.evaluate(async () => {
      const db = window.__db!
      await db.apagar()
      return (await db.listar('contas')).length
    })

    expect(aposApagar).toBe(0)
  })

  test('restaurar rejeita ficheiro inválido', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    const mensagem = await page.evaluate(async () => {
      const db = window.__db!
      try {
        await db.restaurar(new Uint8Array([1, 2, 3, 4, 5]))
        return 'sem erro'
      } catch (e) {
        return (e as Error).message
      }
    })

    expect(mensagem).toBe('O ficheiro não é uma base de dados SQLite válida.')
  })

  test('faz snapshot em segundo plano após cada mutação', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    // Uma mutação persiste e agenda um backup automático (debounced, ~1s).
    await page.evaluate(async () => {
      await window.__db!.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Backup Test',
      })
    })

    // O histórico regista um evento 'backup' logo a seguir (antes do backup
    // periódico dos 10s), provando que a mutação disparou o snapshot.
    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const historico = await window.__db!.listarHistorico()
            return historico.filter((h) => h.tipo === 'backup').length
          }),
        { timeout: 5_000 },
      )
      .toBeGreaterThan(0)
  })

  test('uma mutação (criar/atualizar/remover) dispara o snapshot', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    // Cria e depois remove — ambas as mutações devem gerar snapshot.
    await page.evaluate(async () => {
      await window.__db!.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
      await window.__db!.atualizar('planos', '10-2026', { moeda: 'Euro', sigla_da_moeda: 'USD' })
      await window.__db!.remover('planos', '10-2026')
    })

    await expect
      .poll(
        async () =>
          page.evaluate(async () => {
            const historico = await window.__db!.listarHistorico()
            return historico.filter((h) => h.tipo === 'backup').length
          }),
        { timeout: 5_000 },
      )
      .toBeGreaterThan(0)
  })

  test('restaura automaticamente do snapshot quando a BD principal corrompe', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    // Cria dados e espera o snapshot em segundo plano ficar pronto.
    await page.evaluate(async () => {
      await window.__db!.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Conta Restaurada',
      })
    })
    await expect
      .poll(
        async () =>
          page.evaluate(async () =>
            (await window.__db!.listarHistorico()).some((h) => h.tipo === 'backup'),
          ),
        { timeout: 5_000 },
      )
      .toBe(true)

    // Corrompe a BD principal (pm.db) diretamente no OPFS.
    await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory()
      const handle = await root.getFileHandle('pm.db', { create: true })
      const gravador = await handle.createWritable()
      await gravador.write(new TextEncoder().encode('dados corrompidos'))
      await gravador.close()
    })

    // Recarrega: o worker deteta a corrupção e restaura do pm.backup.db.
    await page.reload()
    await page.waitForLoadState('networkidle')

    const resultado = await page.evaluate(async () => {
      const contas = await window.__db!.listar('contas')
      const historico = await window.__db!.listarHistorico()
      return {
        nomes: contas.map((c) => c.nome),
        restaurou: historico.some((h) => h.tipo === 'restauro'),
      }
    })

    expect(resultado.nomes).toEqual(['Conta Restaurada'])
    expect(resultado.restaurou).toBe(true)
  })
  test('recupera uma gravação interrompida a meio (cópia completa + marca)', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    // A escrita fica gravada no OPFS antes de a promessa resolver.
    await page.evaluate(async () => {
      await window.__db!.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Conta Atómica',
      })
    })

    // Simula o browser a fechar a meio da gravação do ficheiro principal: a cópia
    // (.tmp) e a marca (.tmp.ok) já estão escritas, mas o pm.db ficou vazio.
    await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory()
      const escrever = async (nome: string, bytes: Uint8Array) => {
        const gravador = await (await root.getFileHandle(nome, { create: true })).createWritable()
        await gravador.write(bytes)
        await gravador.close()
      }
      const atual = new Uint8Array(await (await (await root.getFileHandle('pm.db')).getFile()).arrayBuffer())
      await escrever('pm.db.tmp', atual)
      await escrever('pm.db.tmp.ok', new Uint8Array([1]))
      await escrever('pm.db', new Uint8Array(0))
    })

    await page.reload()
    await page.waitForLoadState('networkidle')

    const resultado = await page.evaluate(async () => {
      const contas = await window.__db!.listar('contas')
      const root = await navigator.storage.getDirectory()
      const nomes: string[] = []
      for await (const [nome] of (root as unknown as { entries(): AsyncIterable<[string, unknown]> }).entries()) {
        nomes.push(nome)
      }
      return { contas: contas.map((c) => c.nome), auxiliares: nomes.filter((n) => n.includes('.tmp')) }
    })
    expect(resultado.contas).toEqual(['Conta Atómica'])
    expect(resultado.auxiliares).toEqual([])
  })

  test('recupera do snapshot quando o ficheiro principal desaparece', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('networkidle')

    await page.evaluate(async () => {
      await window.__db!.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Conta do Snapshot',
      })
    })
    await expect
      .poll(
        async () =>
          page.evaluate(async () =>
            (await window.__db!.listarHistorico()).some((h) => h.tipo === 'backup'),
          ),
        { timeout: 5_000 },
      )
      .toBe(true)

    await page.evaluate(async () => {
      const root = await navigator.storage.getDirectory()
      await root.removeEntry('pm.db')
    })

    await page.reload()
    await page.waitForLoadState('networkidle')

    const nomes = await page.evaluate(async () => (await window.__db!.listar('contas')).map((c) => c.nome))
    expect(nomes).toEqual(['Conta do Snapshot'])
  })
  test('zerar as contas funciona numa base com triggers partidos pela migração antiga', async ({ page }) => {
    await page.goto('/backup')
    await page.waitForLoadState('networkidle')

    // Dados: uma conta, um plano e um gasto (o gasto cria um movimento por trigger).
    await page.evaluate(async () => {
      const db = window.__db!
      await db.criar('contas', {
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_conta: 'Ordem',
        iban_id: 'PT50',
        valor: 100000,
        nome: 'Conta Zerada',
      })
      await db.criar('planos', { mes_ano: '10-2026', moeda: 'Euro', sigla_da_moeda: 'EUR' })
      const [conta] = await db.listar('contas')
      await db.criar('gastos', {
        mes_ano: '10-2026',
        id_conta: conta!.id_conta,
        moeda: 'Euro',
        sigla_da_moeda: 'EUR',
        tipo_de_gasto: 'Lazer',
        subtipo: 'Outros',
        valor: 500,
        descricao: 'Café',
      })
      // Simula a base de um utilizador migrada pela versão antiga: o trigger que
      // apaga o movimento de um gasto ficou a apontar para "Movimento_antigo".
      await db.executar('DROP TRIGGER trg_gasto_apagar_movimento')
      await db.executar(
        "CREATE TRIGGER trg_gasto_apagar_movimento AFTER DELETE ON Gasto BEGIN DELETE FROM Movimento_antigo WHERE origem = 'Gasto' AND origem_id = OLD.id_gasto; END",
      )
      await db.salvar()
    })

    // Ao abrir a app outra vez, a reparação recria o trigger.
    await page.reload()
    await page.waitForLoadState('networkidle')

    await page.click('button:has-text("Apagar mas manter dados da conta bancária")')
    await page.click('button:has-text("Zerar as contas")')
    await page.click('.modal button:has-text("Confirmar")')
    await expect(page.locator('.aviso--erro, [role="alert"]').filter({ hasText: 'Movimento_antigo' })).toHaveCount(0)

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
