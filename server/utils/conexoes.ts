/**
 * Armazenamento central de identidade/emparelhamento (ficheiro JSON no servidor).
 *
 * Guarda apenas metadados: o código (ID) de cada dispositivo, um nome legível e
 * os emparelhamentos entre dispositivos. Os dados financeiros NUNCA são lidos nem
 * guardados aqui — na sincronização passam só encriptados ponta-a-ponta (efémero).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

export type Dispositivo = {
  id: string
  nome: string
  criado_em: string
  chave_publica?: string
  /** Última vez que o dispositivo foi visto online (heartbeat de presença). */
  visto_em?: string
}
export type Emparelhamento = { a: string; b: string; criado_em: string }
export type DadosConexao = { dispositivos: Dispositivo[]; emparelhamentos: Emparelhamento[] }

const DIRETORIO = join(process.cwd(), '.data')
const FICHEIRO = join(DIRETORIO, 'conexoes.json')

function ler(): DadosConexao {
  if (!existsSync(FICHEIRO)) return { dispositivos: [], emparelhamentos: [] }
  try {
    const dados = JSON.parse(readFileSync(FICHEIRO, 'utf-8')) as DadosConexao
    return { dispositivos: dados.dispositivos ?? [], emparelhamentos: dados.emparelhamentos ?? [] }
  } catch {
    return { dispositivos: [], emparelhamentos: [] }
  }
}

function gravar(dados: DadosConexao): void {
  if (!existsSync(DIRETORIO)) mkdirSync(DIRETORIO, { recursive: true })
  writeFileSync(FICHEIRO, JSON.stringify(dados, null, 2), 'utf-8')
}

// 6 caracteres alfanuméricos (sem ambíguos: 0/O, 1/I), ex.: "A1B2C3".
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

function gerarCodigo(): string {
  const bytes = randomBytes(6)
  return Array.from(bytes, (b) => ALFABETO[b % ALFABETO.length]).join('')
}

export function registarDispositivo(nome: string): Dispositivo {
  const dados = ler()
  let id = gerarCodigo()
  while (dados.dispositivos.some((d) => d.id === id)) id = gerarCodigo()

  const dispositivo: Dispositivo = {
    id,
    nome: nome || 'Dispositivo',
    criado_em: new Date().toISOString(),
  }
  dados.dispositivos.push(dispositivo)
  gravar(dados)
  return dispositivo
}

export function obterDispositivo(id: string): Dispositivo | null {
  return ler().dispositivos.find((d) => d.id === id) ?? null
}

/** Marca o dispositivo como online agora (heartbeat de presença). */
export function marcarPresenca(id: string): void {
  const dados = ler()
  const dispositivo = dados.dispositivos.find((d) => d.id === id)
  if (!dispositivo) return
  dispositivo.visto_em = new Date().toISOString()
  gravar(dados)
}

/** Atualiza o nome legível de um dispositivo. */
export function guardarNome(id: string, nome: string): void {
  const dados = ler()
  const dispositivo = dados.dispositivos.find((d) => d.id === id)
  if (!dispositivo) throw new Error('Dispositivo não encontrado.')
  dispositivo.nome = nome.trim() || 'Dispositivo'
  gravar(dados)
}

/** Guarda a chave pública ECDH de um dispositivo (para a sincronização E2E). */
export function guardarChavePublica(id: string, chavePublica: string): void {
  const dados = ler()
  const dispositivo = dados.dispositivos.find((d) => d.id === id)
  if (!dispositivo) throw new Error('Dispositivo não encontrado.')
  dispositivo.chave_publica = chavePublica
  gravar(dados)
}

/** Devolve todos os dispositivos emparelhados com `id` (um ou mais). */
export function obterPares(id: string): Dispositivo[] {
  const dados = ler()
  const idsPar = dados.emparelhamentos
    .filter((e) => e.a === id || e.b === id)
    .map((e) => (e.a === id ? e.b : e.a))
  return idsPar
    .map((pid) => dados.dispositivos.find((d) => d.id === pid))
    .filter((d): d is Dispositivo => d != null)
}

/** Remove o emparelhamento entre `id` e `codigo` (deixa de partilhar dados). */
export function desemparelhar(id: string, codigo: string): void {
  const dados = ler()
  dados.emparelhamentos = dados.emparelhamentos.filter(
    (e) => !((e.a === id && e.b === codigo) || (e.a === codigo && e.b === id)),
  )
  gravar(dados)
}

/** Indica se dois dispositivos estão emparelhados entre si. */
export function estaoEmparelhados(a: string, b: string): boolean {
  const dados = ler()
  return dados.emparelhamentos.some(
    (e) => (e.a === a && e.b === b) || (e.a === b && e.b === a),
  )
}

/** Emparelha dois dispositivos pelo código do par. Devolve o dispositivo par. */
export function emparelhar(id: string, codigo: string): Dispositivo {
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
