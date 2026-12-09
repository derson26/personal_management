/**
 * Países e bolsas de valores para os campos «País da cotação», «Nome da Bolsa de
 * Negociação» e «Código da Bolsa de Negociação» das ações (`CamposBolsaAcao.vue`).
 *
 * O país é gravado com o nome em português (`pais`), a bolsa com o nome
 * (`bolsa_nome`) e o código com o MIC da ISO 10383 (`bolsa_codigo`, ex.: XNAS).
 * O `iso` (ISO 3166-1) só serve para mostrar o nome do país na língua da app
 * (`Intl.DisplayNames`).
 */

export type RegiaoBolsa = 'europa' | 'america' | 'asia' | 'africa'

export const REGIOES_BOLSA: RegiaoBolsa[] = ['europa', 'america', 'asia', 'africa']

export interface CodigoBolsa {
  codigo: string
  /** Segmento/mercado, quando a bolsa tem mais de um código (ex.: Xetra). */
  descricao?: string
}

export interface BolsaValores {
  nome: string
  codigos: CodigoBolsa[]
}

export interface PaisBolsas {
  pais: string
  iso: string
  regiao: RegiaoBolsa
  bolsas: BolsaValores[]
}

const b = (nome: string, ...codigos: (string | CodigoBolsa)[]): BolsaValores => ({
  nome,
  codigos: codigos.map((c) => (typeof c === 'string' ? { codigo: c } : c)),
})

const BRVM = b('Bourse Régionale des Valeurs Mobilières (BRVM)', 'XBRV')
const ECSE = b('Eastern Caribbean Securities Exchange (ECSE)', 'XECS')

export const PAISES_BOLSAS: PaisBolsas[] = [
  // Europa
  { pais: 'Países Baixos', iso: 'NL', regiao: 'europa', bolsas: [b('Euronext Amsterdam', 'XAMS')] },
  { pais: 'França', iso: 'FR', regiao: 'europa', bolsas: [b('Euronext Paris', 'XPAR')] },
  { pais: 'Portugal', iso: 'PT', regiao: 'europa', bolsas: [b('Euronext Lisbon', 'XLIS')] },
  { pais: 'Bélgica', iso: 'BE', regiao: 'europa', bolsas: [b('Euronext Brussels', 'XBRU')] },
  { pais: 'Irlanda', iso: 'IE', regiao: 'europa', bolsas: [b('Euronext Dublin', 'XMSM')] },
  { pais: 'Noruega', iso: 'NO', regiao: 'europa', bolsas: [b('Euronext Oslo (Oslo Børs)', 'XOSL')] },
  { pais: 'Itália', iso: 'IT', regiao: 'europa', bolsas: [b('Borsa Italiana (Grupo Euronext)', 'XMIL')] },
  {
    pais: 'Alemanha',
    iso: 'DE',
    regiao: 'europa',
    bolsas: [
      b(
        'Bolsa de Frankfurt (Deutsche Börse / Xetra)',
        { codigo: 'XETR', descricao: 'Xetra' },
        { codigo: 'XFRA', descricao: 'Börse Frankfurt' },
        { codigo: 'XGAT', descricao: 'Tradegate' },
      ),
    ],
  },
  { pais: 'Reino Unido', iso: 'GB', regiao: 'europa', bolsas: [b('London Stock Exchange (LSE)', 'XLON')] },
  { pais: 'Espanha', iso: 'ES', regiao: 'europa', bolsas: [b('Bolsa de Madrid (Grupo BME / SIX)', 'XMAD')] },
  { pais: 'Suíça', iso: 'CH', regiao: 'europa', bolsas: [b('SIX Swiss Exchange (Zurique)', 'XSWX')] },
  { pais: 'Suécia', iso: 'SE', regiao: 'europa', bolsas: [b('Nasdaq Nordic (Estocolmo)', 'XSTO')] },
  { pais: 'Dinamarca', iso: 'DK', regiao: 'europa', bolsas: [b('Nasdaq Nordic (Copenhaga)', 'XCSE')] },
  { pais: 'Finlândia', iso: 'FI', regiao: 'europa', bolsas: [b('Nasdaq Nordic (Helsínquia)', 'XHEL')] },
  { pais: 'Polónia', iso: 'PL', regiao: 'europa', bolsas: [b('Bolsa de Valores de Varsóvia (GPW)', 'XWAR')] },
  // América do Norte e América do Sul
  {
    pais: 'Estados Unidos',
    iso: 'US',
    regiao: 'america',
    bolsas: [b('NYSE (Nova Iorque)', 'XNYS'), b('NASDAQ', 'XNAS')],
  },
  { pais: 'Canadá', iso: 'CA', regiao: 'america', bolsas: [b('Toronto Stock Exchange (TSX)', 'XTSE')] },
  { pais: 'Brasil', iso: 'BR', regiao: 'america', bolsas: [b('B3 (Brasil, Bolsa, Balcão - São Paulo)', 'BVMF')] },
  { pais: 'México', iso: 'MX', regiao: 'america', bolsas: [b('Bolsa Mexicana de Valores (BMV)', 'XMEX')] },
  { pais: 'Chile', iso: 'CL', regiao: 'america', bolsas: [b('Bolsa de Comercio de Santiago', 'XSGO')] },
  { pais: 'Argentina', iso: 'AR', regiao: 'america', bolsas: [b('Bolsas y Mercados Argentinos (BYMA)', 'XBUE')] },
  { pais: 'Colômbia', iso: 'CO', regiao: 'america', bolsas: [b('Bolsa de Valores de Colombia (BVC)', 'XBOG')] },
  // Bolsa regional das Caraíbas Orientais (ECSE, em Basseterre), partilhada por estes países.
  ...(
    [
      ['Anguila', 'AI'],
      ['Antígua e Barbuda', 'AG'],
      ['Dominica', 'DM'],
      ['Granada', 'GD'],
      ['Monserrate', 'MS'],
      ['São Cristóvão e Neves', 'KN'],
      ['Santa Lúcia', 'LC'],
      ['São Vicente e Granadinas', 'VC'],
    ] as const
  ).map(([pais, iso]): PaisBolsas => ({ pais, iso, regiao: 'america', bolsas: [ECSE] })),
  // Ásia e Oceânia
  { pais: 'Japão', iso: 'JP', regiao: 'asia', bolsas: [b('Tokyo Stock Exchange (JPX)', 'XTKS')] },
  {
    pais: 'China',
    iso: 'CN',
    regiao: 'asia',
    bolsas: [b('Shanghai Stock Exchange (SSE)', 'XSHG'), b('Shenzhen Stock Exchange (SZSE)', 'XSHE')],
  },
  { pais: 'Hong Kong', iso: 'HK', regiao: 'asia', bolsas: [b('Hong Kong Stock Exchange (HKEX)', 'XHKG')] },
  {
    pais: 'Índia',
    iso: 'IN',
    regiao: 'asia',
    bolsas: [b('National Stock Exchange (NSE)', 'XNSE'), b('Bombay Stock Exchange (BSE)', 'XBOM')],
  },
  { pais: 'Coreia do Sul', iso: 'KR', regiao: 'asia', bolsas: [b('Korea Exchange (KRX - Seul)', 'XKRX')] },
  { pais: 'Taiwan', iso: 'TW', regiao: 'asia', bolsas: [b('Taiwan Stock Exchange (TWSE)', 'XTAI')] },
  { pais: 'Singapura', iso: 'SG', regiao: 'asia', bolsas: [b('Singapore Exchange (SGX)', 'XSES')] },
  { pais: 'Austrália', iso: 'AU', regiao: 'asia', bolsas: [b('Australian Securities Exchange (ASX)', 'XASX')] },
  { pais: 'Nova Zelândia', iso: 'NZ', regiao: 'asia', bolsas: [b('New Zealand Exchange (NZX)', 'XNZE')] },
  // Médio Oriente e África
  { pais: 'Arábia Saudita', iso: 'SA', regiao: 'africa', bolsas: [b('Saudi Exchange (Tadawul)', 'XSAU')] },
  {
    pais: 'Emirados Árabes Unidos',
    iso: 'AE',
    regiao: 'africa',
    bolsas: [b('Dubai Financial Market (DFM)', 'XDFM'), b('Abu Dhabi Securities Exchange (ADX)', 'XADS')],
  },
  { pais: 'Israel', iso: 'IL', regiao: 'africa', bolsas: [b('Tel Aviv Stock Exchange (TASE)', 'XTAE')] },
  { pais: 'África do Sul', iso: 'ZA', regiao: 'africa', bolsas: [b('Johannesburg Stock Exchange (JSE)', 'XJSE')] },
  { pais: 'Egito', iso: 'EG', regiao: 'africa', bolsas: [b('Egyptian Exchange (EGX)', 'XCAI')] },
  { pais: 'Nigéria', iso: 'NG', regiao: 'africa', bolsas: [b('Nigerian Exchange (NGX)', 'XNSA')] },
  // Bolsa regional da África Ocidental (BRVM, em Abidjan), partilhada por estes países.
  ...(
    [
      ['Costa do Marfim', 'CI'],
      ['Senegal', 'SN'],
      ['Mali', 'ML'],
      ['Burkina Faso', 'BF'],
      ['Benim', 'BJ'],
      ['Níger', 'NE'],
      ['Togo', 'TG'],
      ['Guiné-Bissau', 'GW'],
    ] as const
  ).map(([pais, iso]): PaisBolsas => ({ pais, iso, regiao: 'africa', bolsas: [BRVM] })),
]

/** Texto para comparar (sem acentos, maiúsculas nem espaços nas pontas). */
function normalizar(texto: string | null | undefined): string {
  return (texto ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .trim()
    .toLowerCase()
}

/** O país da lista com este nome (sem olhar a acentos nem maiúsculas). */
export function procurarPais(pais: string | null | undefined): PaisBolsas | undefined {
  const alvo = normalizar(pais)
  if (!alvo) return undefined
  return PAISES_BOLSAS.find((p) => normalizar(p.pais) === alvo)
}

/** As bolsas do país (vazio se o país não estiver na lista). */
export function bolsasDoPais(pais: string | null | undefined): BolsaValores[] {
  return procurarPais(pais)?.bolsas ?? []
}

/** Os códigos da bolsa `nome` do país (vazio se não estiver na lista). */
export function codigosDaBolsa(pais: string | null | undefined, nome: string | null | undefined): CodigoBolsa[] {
  const alvo = normalizar(nome)
  if (!alvo) return []
  return bolsasDoPais(pais).find((bolsa) => normalizar(bolsa.nome) === alvo)?.codigos ?? []
}

/**
 * Nome do país na língua da app (`Intl.DisplayNames`); o gravado em português se
 * o país não estiver na lista, a língua for o português ou o browser não souber.
 */
export function nomePais(pais: string | null | undefined, lingua: string): string {
  const valor = pais ?? ''
  const encontrado = procurarPais(valor)
  if (!encontrado || lingua === 'pt') return encontrado?.pais ?? valor
  try {
    return new Intl.DisplayNames([lingua], { type: 'region' }).of(encontrado.iso) ?? encontrado.pais
  } catch {
    return encontrado.pais
  }
}

/** Os países de cada região, por ordem alfabética do nome na língua da app. */
export function paisesPorRegiao(lingua: string): { regiao: RegiaoBolsa; paises: { valor: string; rotulo: string }[] }[] {
  return REGIOES_BOLSA.map((regiao) => ({
    regiao,
    paises: PAISES_BOLSAS.filter((p) => p.regiao === regiao)
      .map((p) => ({ valor: p.pais, rotulo: nomePais(p.pais, lingua) }))
      .sort((a, c) => a.rotulo.localeCompare(c.rotulo, lingua)),
  }))
}

/**
 * Depois de escolher o país: a bolsa e o código que ficam. Com uma só bolsa (e um só
 * código) escolhe-os; uma bolsa que não seja do país novo é limpa.
 */
export function aoEscolherPais(pais: string, bolsaNome: string, bolsaCodigo: string): { bolsaNome: string; bolsaCodigo: string } {
  const bolsas = bolsasDoPais(pais)
  const atual = bolsas.find((bolsa) => normalizar(bolsa.nome) === normalizar(bolsaNome))
  const nome = bolsas.length === 1 ? bolsas[0]!.nome : (atual?.nome ?? '')
  return { bolsaNome: nome, bolsaCodigo: aoEscolherBolsa(pais, nome, bolsaCodigo) }
}

/** Depois de escolher a bolsa: o código que fica (o único, o atual se for dela, ou vazio). */
export function aoEscolherBolsa(pais: string, bolsaNome: string, bolsaCodigo: string): string {
  const codigos = codigosDaBolsa(pais, bolsaNome)
  if (codigos.length === 1) return codigos[0]!.codigo
  return codigos.find((c) => normalizar(c.codigo) === normalizar(bolsaCodigo))?.codigo ?? ''
}
