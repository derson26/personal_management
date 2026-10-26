/**
 * Armazenamento central de identidade/emparelhamento (ficheiro JSON no servidor).
 *
 * Guarda apenas metadados: o código (ID) de cada dispositivo, um nome legível e
 * os emparelhamentos entre dispositivos. Os dados financeiros NUNCA passam por
 * aqui — continuam nos dispositivos (P2P).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

export type Dispositivo = { id: string; nome: string; criado_em: string }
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

export function obterPar(id: string): Dispositivo | null {
  const dados = ler()
  const emparelhamento = dados.emparelhamentos.find((e) => e.a === id || e.b === id)
  if (!emparelhamento) return null
  const outro = emparelhamento.a === id ? emparelhamento.b : emparelhamento.a
  return dados.dispositivos.find((d) => d.id === outro) ?? null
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
