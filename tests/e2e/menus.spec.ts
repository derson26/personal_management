import { expect, test } from './ajudantes'

test('os submenus ocupam o lugar do menu, com «Voltar», e só há um menu aberto de cada vez', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.evaluate(async () => {
    await window.__db!.criar('contas', {
      moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco', valor: 1000,
    })
  })
  await page.goto('/contas')

  const menu = page.locator('#menu-principal')
  const abrirMenuPrincipal = async () => {
    const botao = page.locator('.topo__botao')
    await expect(botao).toBeVisible()
    if ((await botao.getAttribute('aria-expanded')) !== 'true') await botao.click()
    await expect(botao).toHaveAttribute('aria-expanded', 'true')
  }
  const entrada = (nome: string) => menu.locator('.menu__link--botao', { hasText: nome })
  const titulo = menu.getByTestId('menu-submenu-titulo')
  const financas = menu.getByTestId('menu-ver-inserir')

  // Abrir «Finanças»: o submenu toma o lugar do menu principal, no mesmo painel.
  await abrirMenuPrincipal()
  const altura = (await menu.boundingBox())!.height
  await financas.click()
  await expect(titulo).toContainText('Finanças')
  await expect(menu.locator('.menu__submenu')).toHaveCount(1)
  await expect(entrada('Idioma')).toHaveCount(0)
  await expect(menu.getByText('Painel')).toHaveCount(0)
  // «Voltar» fica à direita do título e repõe o menu principal.
  const voltar = menu.getByTestId('menu-voltar')
  const [caixaMenu, caixaVoltar] = [(await menu.boundingBox())!, (await voltar.boundingBox())!]
  expect(caixaMenu.x + caixaMenu.width - (caixaVoltar.x + caixaVoltar.width)).toBeLessThan(24)
  await voltar.click()
  await expect(titulo).toHaveCount(0)
  await expect(menu.locator('.menu__submenu')).toHaveCount(0)
  await expect(financas).toBeFocused()
  // O mesmo no Idioma e na Conta; o painel não encolhe num submenu curto.
  for (const nome of ['Idioma', 'Conta']) {
    await entrada(nome).click()
    await expect(titulo).toContainText(nome)
    await expect(menu.locator('.menu__submenu')).toHaveCount(1)
    expect((await menu.boundingBox())!.height).toBeGreaterThanOrEqual(altura - 1)
    await voltar.click()
    await expect(entrada('Idioma')).toBeVisible()
  }

  // Fechar o menu dentro de um submenu: volta a abrir no menu principal.
  await financas.click()
  await page.locator('.topo__botao').click()
  await expect(menu).toBeHidden()
  await abrirMenuPrincipal()
  await expect(financas).toBeVisible()
  await page.locator('.topo__botao').click()

  // Com o menu «Ações» de uma conta aberto, abrir um submenu fecha-o.
  await page.locator('.menu-acoes > button').first().click()
  await expect(page.locator('.menu__lista')).toBeVisible()
  await abrirMenuPrincipal()
  await financas.click()
  await expect(titulo).toContainText('Finanças')
  await expect(page.locator('.menu__lista')).toHaveCount(0)
})

test('menu «Finanças»: cada secção abre o Ver e tem o atalho «+ Inserir»', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const menu = page.locator('#menu-principal')
  const abrir = async () => {
    await page.locator('.topo__botao').click()
    await menu.getByTestId('menu-ver-inserir').click()
  }
  await abrir()
  // Um só submenu com as secções (já não há «Ver» e «Inserir» separados).
  // O submenu chama-se «Finanças» (antes «Ver / Inserir»).
  await expect(menu.getByTestId('menu-submenu-titulo')).toContainText('Finanças')
  await expect(menu.locator('.menu__link--botao', { hasText: /^\s*Inserir\s*$/ })).toHaveCount(0)
  const seccoes = menu.locator('.menu__seccao')
  await expect(seccoes).toHaveCount(7)
  for (const [nome, ver, inserir] of [
    ['Plano', '/planos', '/planos/inserir'],
    ['Contas', '/contas', '/contas/inserir'],
    ['Rendimentos', '/rendimentos', '/rendimentos/inserir'],
    ['Gastos', '/gastos', '/gastos/inserir'],
    ['Câmbios', '/cambios', '/cambios/inserir'],
  ] as const) {
    const linha = seccoes.filter({ hasText: nome })
    await expect(linha.locator(`a.menu__link[href="${ver}"]`), nome).toBeVisible()
    await expect(linha.locator(`a[href="${inserir}"]`), nome).toContainText('Inserir')
    await expect(linha.getByTestId('menu-ver'), nome).toHaveAttribute('href', ver)
    await expect(linha.getByTestId('menu-ver'), nome).toContainText('Ver')
  }
  // Desafios: ver e inserir na mesma página — só o botão «Ver», sem atalho.
  const desafios = seccoes.filter({ hasText: 'Desafio' })
  await expect(desafios.getByTestId('menu-ver')).toHaveAttribute('href', '/desafios')
  await expect(desafios.locator('a.menu__inserir:not(.menu__ver)')).toHaveCount(0)

  // Poupança: logo a seguir aos Gastos e só com o «Ver».
  const poupanca = seccoes.nth(4)
  await expect(seccoes.nth(3)).toContainText('Gastos')
  await expect(poupanca).toContainText('Poupança')
  await expect(poupanca.getByTestId('menu-ver')).toHaveAttribute('href', '/poupanca')
  await expect(poupanca.locator('a.menu__inserir:not(.menu__ver)')).toHaveCount(0)

  // O atalho abre o Inserir; o nome da secção abre o Ver.
  await seccoes.filter({ hasText: 'Gastos' }).locator('a[href="/gastos/inserir"]').click()
  await expect(page).toHaveURL(/\/gastos\/inserir$/)
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await abrir()
  await seccoes.filter({ hasText: 'Contas' }).locator('a.menu__link[href="/contas"]').click()
  await expect(page).toHaveURL(/\/contas$/)
  // O botão «Ver» também abre o Ver.
  await abrir()
  await seccoes.filter({ hasText: 'Rendimentos' }).getByTestId('menu-ver').click()
  await expect(page).toHaveURL(/\/rendimentos$/)
})

test('menu «Ações» de uma conta abre ao centro, com o nome da conta, e fecha ao clicar fora', async ({ page }) => {
  for (const tamanho of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(tamanho)
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    await page.evaluate(async () => {
      const contas = await window.__db!.listar('contas')
      if (!contas.length) {
        await window.__db!.criar('contas', {
          moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50', nome: 'Banco', valor: 1000,
        })
      }
    })
    await page.goto('/contas')

    await page.locator('.menu-acoes > button').first().click()
    const cartao = page.getByTestId('menu-acoes-conta')
    await expect(cartao).toBeVisible()
    await expect(cartao.locator('.menu__cabecalho')).toContainText('Banco')

    // Cartão fixo ao centro e inteiro dentro do ecrã.
    const caixa = (await cartao.boundingBox())!
    expect(caixa.x).toBeGreaterThanOrEqual(0)
    expect(caixa.x + caixa.width).toBeLessThanOrEqual(tamanho.width)
    expect(caixa.y + caixa.height).toBeLessThanOrEqual(tamanho.height)
    expect(Math.abs(caixa.x + caixa.width / 2 - tamanho.width / 2)).toBeLessThan(2)
    await expect(page.locator('.menu-fundo')).toHaveCSS('position', 'fixed')

    // Clicar dentro do cartão (no cabeçalho) não fecha; clicar fora fecha.
    await cartao.locator('.menu__titulo').click()
    await expect(cartao).toBeVisible()
    await page.mouse.click(5, tamanho.height - 5)
    await expect(cartao).toHaveCount(0)
  }
})

for (const largura of [320, 375, 768, 1280]) {
  test(`menu «Finanças» a ${largura}px: o nome da secção não passa por baixo dos botões`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 900 })
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    await page.locator('.topo__botao').click()
    await page.locator('#menu-principal').getByTestId('menu-ver-inserir').click()
    const problemas = await page.evaluate(() => {
      const erros: string[] = []
      const menu = document.querySelector('#menu-principal')!.getBoundingClientRect()
      for (const seccao of document.querySelectorAll<HTMLElement>('#menu-principal .menu__seccao')) {
        const nome = seccao.querySelector<HTMLElement>('.menu__link > span:last-child')!
        const botoes = [...seccao.querySelectorAll<HTMLElement>('.menu__inserir')].map((b) => b.getBoundingClientRect())
        if (nome.getBoundingClientRect().right > botoes[0]!.left) erros.push(`sobreposto: ${nome.textContent}`)
        // Os nomes em português cabem inteiros (sem «…»).
        if (nome.scrollWidth > nome.clientWidth + 1) erros.push(`cortado: ${nome.textContent}`)
        for (const b of botoes) if (b.right > menu.right) erros.push(`fora do menu: ${nome.textContent}`)
      }
      return erros
    })
    expect(problemas).toEqual([])
  })
}

for (const largura of [320, 390, 1280]) {
  test(`menu «Finanças» a ${largura}px: Ver, Inserir e Lembrete alinhados em coluna`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: 900 })
    await page.goto('/')
    await page.waitForLoadState('networkidle')
    await page.locator('.topo__botao').click()
    await page.locator('#menu-principal').getByTestId('menu-ver-inserir').click()
    const caixas = await page.evaluate(() => {
      const caixa = (el: Element) => {
        const r = el.getBoundingClientRect()
        return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) }
      }
      const seccoes = [...document.querySelectorAll('#menu-principal .menu__seccao')]
      return {
        ver: seccoes.map((s) => caixa(s.querySelector('.menu__ver')!)),
        inserir: seccoes.map((s) => caixa(s.querySelector('.menu__inserir:not(.menu__ver)')!)),
        lembretes: ['menu-lembrete-rendimentos', 'menu-lembrete'].map((id) =>
          caixa(document.querySelector(`#menu-principal [data-testid="${id}"]`)!),
        ),
      }
    })
    // Todos os «Ver» com a mesma posição e largura; o mesmo nos «Inserir».
    expect(new Set(caixas.ver.map((c) => JSON.stringify(c))).size).toBe(1)
    expect(new Set(caixas.inserir.map((c) => JSON.stringify(c))).size).toBe(1)
    // Os «Lembrete» (Rendimentos e Gastos) começam no «Ver» e acabam no «Inserir».
    for (const lembrete of caixas.lembretes) {
      expect(lembrete.left).toBe(caixas.ver[0]!.left)
      expect(lembrete.right).toBe(caixas.inserir[0]!.right)
    }
  })
}

test('menu: um risco separa cada entrada e cada secção do Finanças', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  await page.locator('.topo__botao').click()
  const menu = page.locator('#menu-principal')
  await menu.getByTestId('menu-ver-inserir').click()
  // Entre as 7 secções do Finanças: 6 riscos (o Lembrete fica com a sua secção).
  await expect(menu.locator('.menu__risco')).toHaveCount(6)
  // Nos Rendimentos e nos Gastos, o risco vem depois da linha do Lembrete.
  const ordem = await page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="menu-seccoes"] > *')].map((el) => el.className.split(' ')[0]),
  )
  const extras = ordem.flatMap((classe, i) => (classe === 'menu__seccao-extra' ? [i] : []))
  expect(extras).toHaveLength(2)
  for (const i of extras) expect(ordem[i + 1]).toBe('menu__risco')
  await menu.getByTestId('menu-voltar').click()
  // Menu principal: as entradas a seguir à primeira têm o risco por cima (::before).
  const riscos = await page.evaluate(() =>
    [...document.querySelectorAll('#menu-principal > .menu__link')].map(
      (el) => getComputedStyle(el, '::before').borderTopStyle,
    ),
  )
  expect(riscos[0]).not.toBe('solid')
  expect(riscos.slice(1).every((r) => r === 'solid')).toBe(true)
})

test('menu aberto: a página por trás fica escurecida, o menu fica por cima e fecha no fundo ou com Escape', async ({ page }) => {
  await page.goto('/')
  await page.waitForLoadState('networkidle')
  const fundo = page.getByTestId('menu-fundo-escuro')
  await expect(fundo).toHaveCount(0)

  await page.locator('.topo__botao').click()
  await expect(page.locator('#menu-principal')).toBeVisible()
  await expect(fundo).toBeVisible()
  const estilo = await fundo.evaluate((el) => {
    const s = getComputedStyle(el)
    return { posicao: s.position, fundo: s.backgroundColor, z: s.zIndex }
  })
  expect(estilo.posicao).toBe('fixed')
  // Quase preto e opaco (a página fica pouco visível).
  const alfa = Number(estilo.fundo.match(/[\d.]+\)$/)?.[0].replace(')', '') ?? 1)
  expect(alfa).toBeGreaterThanOrEqual(0.7)
  // O menu e a barra superior ficam por cima do fundo.
  expect(Number(estilo.z)).toBeLessThan(30)
  // O menu (com as secções do Finanças abertas) fica por cima do fundo e responde ao toque.
  await page.locator('#menu-principal').getByTestId('menu-ver-inserir').click()
  const desafios = page.locator('#menu-principal .menu__seccao').last().locator('.menu__ver')
  await desafios.scrollIntoViewIfNeeded()
  const topo = await desafios.evaluate((el) => {
    const r = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  })
  expect(topo).toBe(true)

  // Clicar no fundo (fora do menu) fecha o menu (no principal, o menu é curto).
  await page.locator('#menu-principal').getByTestId('menu-voltar').click()
  const vp = page.viewportSize()!
  await page.mouse.click(5, vp.height - 5)
  await expect(page.locator('#menu-principal')).toBeHidden()
  await expect(fundo).toHaveCount(0)

  // Escape também fecha.
  await page.locator('.topo__botao').click()
  await expect(fundo).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#menu-principal')).toBeHidden()
  await expect(fundo).toHaveCount(0)
})

test('menu: «Conta» com o nome do utilizador e «Terminar sessão» no fim, depois da Informação', async ({ page }) => {
  const menu = page.locator('#menu-principal')
  await page.goto('/')
  await page.locator('.topo__botao').click()
  await expect(menu.getByTestId('menu-conta-nome')).toHaveText('Teste E2E')
  await expect(menu).not.toContainText('Espaço de')

  const entradas = menu.locator(':scope > .menu__link')
  await expect(entradas.nth(-2)).toContainText('Informação')
  await expect(entradas.last()).toHaveText('Terminar sessão')
  // Já não está dentro do submenu «Conta».
  await menu.locator('.menu__link--botao', { hasText: 'Conta' }).click()
  await expect(menu.locator('.menu__submenu')).toBeVisible()
  await expect(menu.getByText('Terminar sessão')).toHaveCount(0)
  await menu.getByTestId('menu-voltar').click()

  await menu.getByTestId('menu-sair').click()
  await expect(page).toHaveURL(/\/entrar$/)
  // Sem sessão (a Informação continua acessível) já não aparece.
  await page.goto('/informacao')
  await page.locator('.topo__botao').click()
  await expect(menu.getByText('Informação')).toBeVisible()
  await expect(menu.getByTestId('menu-sair')).toHaveCount(0)
})
