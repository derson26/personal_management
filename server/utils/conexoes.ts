/**
 * Armazenamento central de identidade/emparelhamento/presença dos dispositivos.
 *
 * Guarda metadados: o código (ID), nome, browser, IP, país e a última presença
 * (online/offline). Os dados financeiros NUNCA são lidos nem guardados aqui.
 *
 * Com `DATABASE_URL` (produção, ex.: Neon/Postgres) usa a base central
 * persistente; sem ela (local/dev/testes) cai num ficheiro JSON em
 * `.data/conexoes.json` para a app continuar utilizável sem infraestrutura.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gerarCodigo } from './codigo'
import {
  desemparelhar as desemparelharPg,
  emparelhar as emparelharPg,
  estaoEmparelhados as estaoEmparelhadosPg,
  guardarNome as guardarNomePg,
  marcarPresenca as marcarPresencaPg,
  obterCodigoGrupo as obterCodigoGrupoPg,
  obterDispositivo as obterDispositivoPg,
  obterPares as obterParesPg,
  registarDispositivo as registarDispositivoPg,
} from './conexoes-postgres'

export type Dispositivo = {
  id: string
  nome: string
  criado_em: string
  visto_em?: string
  browser?: string
  ip?: string
  pais?: string
}

export type MetaDispositivo = { browser?: string; ip?: string; pais?: string }

const USAR_POSTGRES = Boolean(process.env.DATABASE_URL)

// --- armazenamento JSON (fallback sem DATABASE_URL) --------------------------

type Emparelhamento = { a: string; b: string; criado_em: string }
type DadosJson = { dispositivos: Dispositivo[]; emparelhamentos: Emparelhamento[] }

const DIRETORIO = join(process.cwd(), '.data')
const FICHEIRO = join(DIRETORIO, 'conexoes.json')

function ler(): DadosJson {
  if (!existsSync(FICHEIRO)) return { dispositivos: [], emparelhamentos: [] }
  try {
    const dados = JSON.parse(readFileSync(FICHEIRO, 'utf-8')) as DadosJson
    return { dispositivos: dados.dispositivos ?? [], emparelhamentos: dados.emparelhamentos ?? [] }
  } catch {
    return { dispositivos: [], emparelhamentos: [] }
  }
}

function gravar(dados: DadosJson): void {
  if (!existsSync(DIRETORIO)) mkdirSync(DIRETORIO, { recursive: true })
  writeFileSync(FICHEIRO, JSON.stringify(dados, null, 2), 'utf-8')
}

function registarDispositivoJson(nome: string, meta: MetaDispositivo, id?: string): Dispositivo {
  const dados = ler()

  // Idempotente: se o browser já tem um ID guardado e o servidor o perdeu
  // (ex.: deploy), re-regista com o MESMO ID em vez de gerar um novo — assim o
  // ID do dispositivo é estável e o emparelhamento não se parte.
  if (id) {
    const existente = dados.dispositivos.find((d) => d.id === id)
    if (existente) return existente
  }

  let novoId = id
  if (!novoId) {
    do {
      novoId = gerarCodigo()
    } while (dados.dispositivos.some((d) => d.id === novoId))
  }

  const dispositivo: Dispositivo = {
    id: novoId,
    nome: nome || 'Dispositivo',
    criado_em: new Date().toISOString(),
    browser: meta.browser,
    ip: meta.ip,
    pais: meta.pais,
  }
  dados.dispositivos.push(dispositivo)
  gravar(dados)
  return dispositivo
}

function obterDispositivoJson(id: string): Dispositivo | null {
  return ler().dispositivos.find((d) => d.id === id) ?? null
}

function marcarPresencaJson(id: string, meta: MetaDispositivo): void {
  const dados = ler()
  const dispositivo = dados.dispositivos.find((d) => d.id === id)
  if (!dispositivo) return
  dispositivo.visto_em = new Date().toISOString()
  if (meta.browser) dispositivo.browser = meta.browser
  if (meta.ip) dispositivo.ip = meta.ip
  if (meta.pais) dispositivo.pais = meta.pais
  gravar(dados)
}

function guardarNomeJson(id: string, nome: string): void {
  const dados = ler()
  const dispositivo = dados.dispositivos.find((d) => d.id === id)
  if (!dispositivo) throw new Error('Dispositivo não encontrado.')
  dispositivo.nome = nome.trim() || 'Dispositivo'
  gravar(dados)
}

function obterParesJson(id: string): Dispositivo[] {
  const dados = ler()
  const idsPar = dados.emparelhamentos
    .filter((e) => e.a === id || e.b === id)
    .map((e) => (e.a === id ? e.b : e.a))
  return idsPar
    .map((pid) => dados.dispositivos.find((d) => d.id === pid))
    .filter((d): d is Dispositivo => d != null)
}

function desemparelharJson(id: string, codigo: string): void {
  const dados = ler()
  dados.emparelhamentos = dados.emparelhamentos.filter(
    (e) => !((e.a === id && e.b === codigo) || (e.a === codigo && e.b === id)),
  )
  gravar(dados)
}

function estaoEmparelhadosJson(a: string, b: string): boolean {
  const dados = ler()
  return dados.emparelhamentos.some(
    (e) => (e.a === a && e.b === b) || (e.a === b && e.b === a),
  )
}

function emparelharJson(id: string, codigo: string): Dispositivo {
  if (id === codigo) throw new Error('Não podes emparelhar um dispositivo consigo próprio.')
  const dados = ler()
  const par = dados.dispositivos.find((d) => d.id === codigo)
  if (!par) throw new Error('Código não encontrado.')

  const jaExiste = dados.emparelhamentos.some(
    (e) => (e.a === id && e.b === codigo) || (e.a === codigo && e.b === id),
  )
  if (!jaExiste) {
    dados.emparelhamentos.push({ a: id, b: codigo, criado_em: new Date().toISOString() })
    gravar(dados)
  }
  return par
}

/**
 * Código de partilha do grupo (a chave da BD central). É o dispositivo mais
 * antigo do componente conexo de emparelhamentos que contém `id`.
 *
 * Usa o dispositivo mais antigo (por `criado_em`, com desempate pelo id) para o
 * código ser **estável**: um dispositivo que entra no grupo é sempre mais
 * recente do que os já existentes, por isso nunca muda a chave do grupo ao
 * emparelhar mais um dispositivo.
 */
function obterCodigoGrupoJson(id: string): string {
  const dados = ler()

  // Grafo de emparelhamentos (não orientado).
  const adj = new Map<string, Set<string>>()
  const ligar = (a: string, b: string) => {
    if (!adj.has(a)) adj.set(a, new Set())
    if (!adj.has(b)) adj.set(b, new Set())
    adj.get(a)!.add(b)
    adj.get(b)!.add(a)
  }
  for (const e of dados.emparelhamentos) ligar(e.a, e.b)

  // Componente conexo que contém `id`.
  const visitados = new Set<string>([id])
  const fila = [id]
  while (fila.length) {
    const atual = fila.pop()!
    for (const vizinho of adj.get(atual) ?? []) {
      if (!visitados.has(vizinho)) {
        visitados.add(vizinho)
        fila.push(vizinho)
      }
    }
  }

  const doGrupo = dados.dispositivos.filter((d) => visitados.has(d.id))
  if (!doGrupo.length) return id
  doGrupo.sort((a, b) => {
    const ca = a.criado_em ?? ''
    const cb = b.criado_em ?? ''
    if (ca !== cb) return ca < cb ? -1 : 1
    return a.id < b.id ? -1 : 1
  })
  return doGrupo[0].id
}

// --- API pública (dispatch JSON/Postgres) ------------------------------------

export async function registarDispositivo(
  nome: string,
  meta: MetaDispositivo = {},
  id?: string,
): Promise<Dispositivo> {
  return USAR_POSTGRES ? registarDispositivoPg(nome, meta, id) : registarDispositivoJson(nome, meta, id)
}

export async function obterDispositivo(id: string): Promise<Dispositivo | null> {
  return USAR_POSTGRES ? obterDispositivoPg(id) : obterDispositivoJson(id)
}

export async function marcarPresenca(id: string, meta: MetaDispositivo = {}): Promise<void> {
  if (USAR_POSTGRES) return marcarPresencaPg(id, meta)
  marcarPresencaJson(id, meta)
}

export async function guardarNome(id: string, nome: string): Promise<void> {
  if (USAR_POSTGRES) return guardarNomePg(id, nome)
  guardarNomeJson(id, nome)
}

export async function obterPares(id: string): Promise<Dispositivo[]> {
  return USAR_POSTGRES ? obterParesPg(id) : obterParesJson(id)
}

export async function desemparelhar(id: string, codigo: string): Promise<void> {
  if (USAR_POSTGRES) return desemparelharPg(id, codigo)
  desemparelharJson(id, codigo)
}

export async function estaoEmparelhados(a: string, b: string): Promise<boolean> {
  return USAR_POSTGRES ? estaoEmparelhadosPg(a, b) : estaoEmparelhadosJson(a, b)
}

export async function emparelhar(id: string, codigo: string): Promise<Dispositivo> {
  return USAR_POSTGRES ? emparelharPg(id, codigo) : emparelharJson(id, codigo)
}

/** Código de partilha do grupo (chave da BD central) para um dispositivo. */
export async function obterCodigoGrupo(id: string): Promise<string> {
  return USAR_POSTGRES ? obterCodigoGrupoPg(id) : obterCodigoGrupoJson(id)
}
