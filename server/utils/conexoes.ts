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
import { obterCodigoGrupoDe, obterComponenteDe } from '../lib/grupo'
import {
  desemparelhar as desemparelharPg,
  definirChavePublica as definirChavePublicaPg,
  definirChaveSyncCifrada as definirChaveSyncCifradaPg,
  emparelhar as emparelharPg,
  estaoEmparelhados as estaoEmparelhadosPg,
  guardarNome as guardarNomePg,
  marcarPresenca as marcarPresencaPg,
  obterCodigoGrupo as obterCodigoGrupoPg,
  obterDispositivo as obterDispositivoPg,
  obterPares as obterParesPg,
  registarDispositivo as registarDispositivoPg,
} from '../lib/conexoes-postgres'

export type Dispositivo = {
  id: string
  nome: string
  criado_em: string
  visto_em?: string
  browser?: string
  ip?: string
  pais?: string
  /** Chave pública RSA (SPKI, base64) para partilha automática da chave de sincronização. */
  chave_publica?: string
  /** Chave de sincronização cifrada com a chave pública deste dispositivo (relay). */
  chave_sync_cifrada?: string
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

function definirChavePublicaJson(id: string, chavePublica: string): void {
  const dados = ler()
  const dispositivo = dados.dispositivos.find((d) => d.id === id)
  if (!dispositivo) throw new Error('Dispositivo não encontrado.')
  dispositivo.chave_publica = chavePublica
  gravar(dados)
}

function definirChaveSyncCifradaJson(para: string, chave: string): void {
  const dados = ler()
  const dispositivo = dados.dispositivos.find((d) => d.id === para)
  if (!dispositivo) throw new Error('Dispositivo não encontrado.')
  dispositivo.chave_sync_cifrada = chave
  gravar(dados)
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

  // Emparelhamento transitivo: liga os dois grupos (componentes conexos) num
  // clique — emparelhar com um membro liga automaticamente a todos os demais.
  const componente1 = obterComponenteDe(id, dados.emparelhamentos)
  const componente2 = obterComponenteDe(codigo, dados.emparelhamentos)

  for (const a of componente1) {
    for (const b of componente2) {
      if (a === b) continue
      const jaExiste = dados.emparelhamentos.some(
        (e) => (e.a === a && e.b === b) || (e.a === b && e.b === a),
      )
      if (!jaExiste) {
        dados.emparelhamentos.push({ a, b, criado_em: new Date().toISOString() })
      }
    }
  }
  gravar(dados)
  return par
}

/**
 * Código de partilha do grupo (a chave da BD central): o dispositivo mais
 * antigo do componente conexo de emparelhamentos que contém `id`.
 * A lógica está em `server/lib/grupo.ts` (função pura testável).
 */
function obterCodigoGrupoJson(id: string): string {
  const dados = ler()
  return obterCodigoGrupoDe(id, dados.dispositivos, dados.emparelhamentos)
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

/** Regista a chave pública RSA (SPKI, base64) do dispositivo no servidor. */
export async function definirChavePublica(id: string, chavePublica: string): Promise<void> {
  if (USAR_POSTGRES) return definirChavePublicaPg(id, chavePublica)
  definirChavePublicaJson(id, chavePublica)
}

/** Guarda a chave de sincronização cifrada com a chave pública de `para` (relay). */
export async function definirChaveSyncCifrada(para: string, chave: string): Promise<void> {
  if (USAR_POSTGRES) return definirChaveSyncCifradaPg(para, chave)
  definirChaveSyncCifradaJson(para, chave)
}
