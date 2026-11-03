/**
 * Armazenamento central de identidade/emparelhamento/presença dos dispositivos.
 *
 * Guarda metadados: o código (ID), nome, browser, país, a última presença
 * (online/offline) e o hash do token secreto do dispositivo. Os dados
 * financeiros NUNCA são lidos nem guardados aqui.
 *
 * Com `DATABASE_URL` (produção, ex.: Neon/Postgres) usa a base central
 * persistente; sem ela (local/dev/testes) cai num ficheiro JSON em
 * `.data/conexoes.json` (ou `PM_DATA_DIR`) para a app continuar utilizável sem
 * infraestrutura.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ehCodigoValido, gerarCodigo, hashesIguais } from './codigo'
import { presenca } from './presenca'
import { obterCodigoGrupoDe, obterComponenteDe } from '../lib/grupo'
import {
  ErroConexao,
  VALIDADE_PEDIDO_MS,
  publico,
  vistaDePar,
  type Dispositivo,
  type DispositivoGuardado,
  type MetaDispositivo,
  type ResultadoToken,
} from '../lib/dispositivo'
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
  restabelecer as restabelecerPg,
  verificarToken as verificarTokenPg,
} from '../lib/conexoes-postgres'

export {
  ErroConexao,
  VALIDADE_PEDIDO_MS,
  publico,
  vistaDePar,
  type Dispositivo,
  type DispositivoGuardado,
  type MetaDispositivo,
  type ResultadoToken,
} from '../lib/dispositivo'

const USAR_POSTGRES = Boolean(process.env.DATABASE_URL)

// --- armazenamento JSON (fallback sem DATABASE_URL) --------------------------

type Emparelhamento = { a: string; b: string; criado_em: string }
/** Pedido de re-emparelhamento (`de` quer voltar a ligar-se a `para`). */
type Pedido = { de: string; para: string; criado_em: string }
type DadosJson = {
  dispositivos: DispositivoGuardado[]
  emparelhamentos: Emparelhamento[]
  pedidos: Pedido[]
}

function diretorio(): string {
  return process.env.PM_DATA_DIR || join(process.cwd(), '.data')
}

function ficheiro(): string {
  return join(diretorio(), 'conexoes.json')
}

function ler(): DadosJson {
  const vazio: DadosJson = { dispositivos: [], emparelhamentos: [], pedidos: [] }
  if (!existsSync(ficheiro())) return vazio
  try {
    const dados = JSON.parse(readFileSync(ficheiro(), 'utf-8')) as Partial<DadosJson>
    return {
      dispositivos: dados.dispositivos ?? [],
      emparelhamentos: dados.emparelhamentos ?? [],
      pedidos: dados.pedidos ?? [],
    }
  } catch {
    return vazio
  }
}

function gravar(dados: DadosJson): void {
  if (!existsSync(diretorio())) mkdirSync(diretorio(), { recursive: true })
  // Não persiste o IP (privacidade): limpa registos antigos que ainda o tenham.
  for (const d of dados.dispositivos) delete d.ip
  writeFileSync(ficheiro(), JSON.stringify(dados, null, 2), 'utf-8')
}

function ligados(dados: DadosJson, a: string, b: string): boolean {
  return dados.emparelhamentos.some((e) => (e.a === a && e.b === b) || (e.a === b && e.b === a))
}

function registarDispositivoJson(
  nome: string,
  meta: MetaDispositivo,
  tokenHash: string,
  id?: string,
): Dispositivo {
  const dados = ler()

  // Idempotente: se o browser já tem um ID guardado e o servidor o perdeu
  // (ex.: deploy), re-regista com o MESMO ID em vez de gerar um novo — assim o
  // ID do dispositivo é estável e o emparelhamento não se parte.
  if (id) {
    const existente = dados.dispositivos.find((d) => d.id === id)
    if (existente) {
      if (existente.token_hash) {
        if (!hashesIguais(existente.token_hash, tokenHash)) {
          throw new ErroConexao(403, 'Este código pertence a outro dispositivo.')
        }
      } else {
        // Dispositivo antigo (anterior aos tokens): fica com o primeiro token apresentado.
        existente.token_hash = tokenHash
        gravar(dados)
      }
      return publico(existente)
    }
    if (!ehCodigoValido(id)) throw new ErroConexao(400, 'Código de dispositivo inválido.')
  }

  let novoId = id
  if (!novoId) {
    do {
      novoId = gerarCodigo()
    } while (dados.dispositivos.some((d) => d.id === novoId))
  }

  const dispositivo: DispositivoGuardado = {
    id: novoId,
    nome: nome || 'Dispositivo',
    criado_em: new Date().toISOString(),
    browser: meta.browser,
    pais: meta.pais,
    token_hash: tokenHash,
  }
  dados.dispositivos.push(dispositivo)
  gravar(dados)
  return publico(dispositivo)
}

function verificarTokenJson(id: string, tokenHash: string): ResultadoToken {
  const d = ler().dispositivos.find((x) => x.id === id)
  if (!d) return 'inexistente'
  return d.token_hash && hashesIguais(d.token_hash, tokenHash) ? 'ok' : 'invalido'
}

function obterDispositivoJson(id: string): Dispositivo | null {
  const d = ler().dispositivos.find((x) => x.id === id)
  return d ? publico(d) : null
}

function marcarPresencaJson(id: string, meta: MetaDispositivo): void {
  const dados = ler()
  const dispositivo = dados.dispositivos.find((d) => d.id === id)
  if (!dispositivo) return
  dispositivo.visto_em = new Date().toISOString()
  if (meta.browser) dispositivo.browser = meta.browser
  if (meta.pais) dispositivo.pais = meta.pais
  gravar(dados)
}

function guardarNomeJson(id: string, nome: string): void {
  const dados = ler()
  const dispositivo = dados.dispositivos.find((d) => d.id === id)
  if (!dispositivo) throw new ErroConexao(404, 'Dispositivo não encontrado.')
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
    .filter((d): d is DispositivoGuardado => d != null)
    .map(vistaDePar)
}

function definirChavePublicaJson(id: string, chavePublica: string): void {
  const dados = ler()
  const dispositivo = dados.dispositivos.find((d) => d.id === id)
  if (!dispositivo) throw new ErroConexao(404, 'Dispositivo não encontrado.')
  dispositivo.chave_publica = chavePublica
  gravar(dados)
}

function definirChaveSyncCifradaJson(para: string, chave: string): void {
  const dados = ler()
  const dispositivo = dados.dispositivos.find((d) => d.id === para)
  if (!dispositivo) throw new ErroConexao(404, 'Dispositivo não encontrado.')
  dispositivo.chave_sync_cifrada = chave
  gravar(dados)
}

function desemparelharJson(id: string, codigo: string): void {
  const dados = ler()
  dados.emparelhamentos = dados.emparelhamentos.filter(
    (e) => !((e.a === id && e.b === codigo) || (e.a === codigo && e.b === id)),
  )
  dados.pedidos = dados.pedidos.filter(
    (p) => !((p.de === id && p.para === codigo) || (p.de === codigo && p.para === id)),
  )
  gravar(dados)
}

function estaoEmparelhadosJson(a: string, b: string): boolean {
  return ligados(ler(), a, b)
}

function emparelharJson(id: string, codigo: string): Dispositivo {
  if (id === codigo) throw new ErroConexao(400, 'Não podes emparelhar um dispositivo consigo próprio.')
  const dados = ler()
  const par = dados.dispositivos.find((d) => d.id === codigo)
  if (!par) throw new ErroConexao(404, 'Código não encontrado.')

  // Emparelhamento transitivo: liga os dois grupos (componentes conexos) num
  // clique — emparelhar com um membro liga automaticamente a todos os demais.
  const componente1 = obterComponenteDe(id, dados.emparelhamentos)
  const componente2 = obterComponenteDe(codigo, dados.emparelhamentos)

  for (const a of componente1) {
    for (const b of componente2) {
      if (a === b || ligados(dados, a, b)) continue
      dados.emparelhamentos.push({ a, b, criado_em: new Date().toISOString() })
    }
  }
  gravar(dados)
  return vistaDePar(par)
}

/**
 * Re-emparelhamento após o servidor perder o registo (deploy): cada lado pede
 * para voltar a ligar-se aos pares que guardou no browser, e a ligação só é
 * refeita quando **os dois** o pedem. Um dispositivo sozinho não consegue
 * ligar-se a um grupo que não o reconhece.
 */
function restabelecerJson(id: string, pares: string[]): void {
  const dados = ler()
  const agora = Date.now()
  dados.pedidos = dados.pedidos.filter((p) => agora - Date.parse(p.criado_em) < VALIDADE_PEDIDO_MS)
  for (const par of new Set(pares)) {
    if (par === id || ligados(dados, id, par)) continue
    const reciproco = dados.pedidos.findIndex((p) => p.de === par && p.para === id)
    if (reciproco >= 0) {
      dados.pedidos.splice(reciproco, 1)
      dados.emparelhamentos.push({ a: id, b: par, criado_em: new Date().toISOString() })
    } else if (!dados.pedidos.some((p) => p.de === id && p.para === par)) {
      dados.pedidos.push({ de: id, para: par, criado_em: new Date().toISOString() })
    }
  }
  gravar(dados)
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

/**
 * Regista (ou recupera) um dispositivo. `tokenHash` é o SHA-256 do token
 * secreto gerado pelo browser: quem não o tiver não consegue usar o ID.
 */
export async function registarDispositivo(
  nome: string,
  meta: MetaDispositivo,
  tokenHash: string,
  id?: string,
): Promise<Dispositivo> {
  return USAR_POSTGRES
    ? registarDispositivoPg(nome, meta, tokenHash, id)
    : registarDispositivoJson(nome, meta, tokenHash, id)
}

/** Verifica o token (hash) de um dispositivo. */
export async function verificarToken(id: string, tokenHash: string): Promise<ResultadoToken> {
  return USAR_POSTGRES ? verificarTokenPg(id, tokenHash) : verificarTokenJson(id, tokenHash)
}

export async function obterDispositivo(id: string): Promise<Dispositivo | null> {
  const d = USAR_POSTGRES ? await obterDispositivoPg(id) : obterDispositivoJson(id)
  return d ? presenca.aplicar(d) : null
}

/**
 * Heartbeat de presença: fica em memória (ver `presenca.ts`) e só é gravado no
 * armazenamento quando os metadados mudam ou de 10 em 10 minutos.
 */
export async function marcarPresenca(id: string, meta: MetaDispositivo = {}): Promise<void> {
  if (!presenca.registar(id, meta)) return
  if (USAR_POSTGRES) return marcarPresencaPg(id, meta)
  marcarPresencaJson(id, meta)
}

export async function guardarNome(id: string, nome: string): Promise<void> {
  if (USAR_POSTGRES) return guardarNomePg(id, nome)
  guardarNomeJson(id, nome)
}

export async function obterPares(id: string): Promise<Dispositivo[]> {
  const pares = USAR_POSTGRES ? await obterParesPg(id) : obterParesJson(id)
  return pares.map((p) => presenca.aplicar(p))
}

export async function desemparelhar(id: string, codigo: string): Promise<void> {
  if (USAR_POSTGRES) return desemparelharPg(id, codigo)
  desemparelharJson(id, codigo)
}

export async function estaoEmparelhados(a: string, b: string): Promise<boolean> {
  return USAR_POSTGRES ? estaoEmparelhadosPg(a, b) : estaoEmparelhadosJson(a, b)
}

/**
 * Liga `id` ao grupo de `codigo`. Só deve ser chamado depois de validado o
 * consentimento (convite consumido) — ver `/api/conexao/emparelhar`.
 */
export async function emparelhar(id: string, codigo: string): Promise<Dispositivo> {
  return USAR_POSTGRES ? emparelharPg(id, codigo) : emparelharJson(id, codigo)
}

/** Pede para voltar a ligar `id` aos `pares` (só liga quando o par também o pedir). */
export async function restabelecer(id: string, pares: string[]): Promise<void> {
  if (USAR_POSTGRES) return restabelecerPg(id, pares)
  restabelecerJson(id, pares)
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
