import { randomBytes } from 'node:crypto'
import initSqlJs from 'sql.js'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bd, cifrarDadosPendentes, definirBd, executorPglite } from '../../server/lib/bd'
import { cifrarDados, decifrarDados, estaCifrado, lerChave } from '../../server/lib/cifra-dados'
import { registarUtilizador, listarEspacos } from '../../server/lib/contas'
import { aplicarOperacao, limparCacheEspacos, obterSnapshot } from '../../server/lib/espaco'

const opcoes = { timeout: 30_000 }
const chave = () => randomBytes(32).toString('hex')
const SQLITE = Buffer.from('SQLite format 3\0')

function definirChaves(atual?: string, anteriores?: string) {
  if (atual) process.env.PM_CHAVE_DADOS = atual
  else delete process.env.PM_CHAVE_DADOS
  if (anteriores) process.env.PM_CHAVES_DADOS_ANTERIORES = anteriores
  else delete process.env.PM_CHAVES_DADOS_ANTERIORES
}

afterEach(() => definirChaves())

describe('cifra dos dados (AES-256-GCM)', () => {
  it('cifra e decifra; os bytes cifrados não contêm o original', () => {
    definirChaves(chave())
    const original = new Uint8Array(Buffer.concat([SQLITE, Buffer.from('Conta Banco 1234,56 EUR')]))
    const c = cifrarDados(original, 7)
    expect(estaCifrado(c)).toBe(true)
    expect(Buffer.from(c).includes(Buffer.from('Banco'))).toBe(false)
    expect(Buffer.from(c).includes(SQLITE)).toBe(false)
    expect(Buffer.from(decifrarDados(c, 7))).toEqual(Buffer.from(original))
    // IV aleatório: cifrar duas vezes dá bytes diferentes.
    expect(Buffer.from(cifrarDados(original, 7)).equals(Buffer.from(c))).toBe(false)
  })

  it('não abre noutro espaço nem com os bytes alterados', () => {
    definirChaves(chave())
    const c = cifrarDados(new Uint8Array(SQLITE), 1)
    expect(() => decifrarDados(c, 2)).toThrow(/desencriptar/)
    const alterado = new Uint8Array(c)
    alterado[alterado.length - 1]! ^= 1
    expect(() => decifrarDados(alterado, 1)).toThrow(/desencriptar/)
  })

  it('sem chave grava em claro e lê dados em claro; com dados cifrados e sem chave dá erro', () => {
    const k = chave()
    definirChaves(k)
    const c = cifrarDados(new Uint8Array(SQLITE), 1)
    definirChaves()
    expect(cifrarDados(new Uint8Array(SQLITE), 1)).toEqual(new Uint8Array(SQLITE))
    expect(decifrarDados(new Uint8Array(SQLITE), 1)).toEqual(new Uint8Array(SQLITE))
    expect(() => decifrarDados(c, 1)).toThrow(/falta a chave/)
    // Com a chave como «anterior» volta a abrir.
    definirChaves(chave(), k)
    expect(Buffer.from(decifrarDados(c, 1))).toEqual(SQLITE)
  })

  it('aceita chave em hex ou base64 e recusa tamanhos errados', () => {
    expect(lerChave('a'.repeat(64)).bytes).toHaveLength(32)
    expect(lerChave(randomBytes(32).toString('base64')).bytes).toHaveLength(32)
    expect(() => lerChave('curta')).toThrow(/32 bytes/)
  })
})

describe('cifra no servidor (Postgres)', opcoes, () => {
  beforeEach(async () => {
    limparCacheEspacos()
    definirBd(await executorPglite())
  }, 30_000)

  async function espacoComConta() {
    const u = await registarUtilizador('ana@x.pt', 'Ana', 'password1')
    const [espaco] = await listarEspacos(u.id)
    await aplicarOperacao(espaco!.id, u.id, {
      tipo: 'criar',
      recurso: 'contas',
      corpo: { moeda: 'Euro', sigla_da_moeda: 'EUR', tipo_de_conta: 'Ordem', iban_id: 'PT50SEGREDO', nome: 'Banco Secreto' },
    })
    return { u, idEspaco: espaco!.id }
  }

  const dadosNaBd = async (idEspaco: number) =>
    Buffer.from((await (await bd()).consulta('SELECT dados FROM espacos WHERE id = $1', [idEspaco])).rows[0]!.dados as Uint8Array)

  it('com PM_CHAVE_DADOS, o Postgres só guarda bytes cifrados e a app lê-os', async () => {
    definirChaves(chave())
    const { idEspaco } = await espacoComConta()
    const naBd = await dadosNaBd(idEspaco)
    expect(estaCifrado(naBd)).toBe(true)
    expect(naBd.includes(Buffer.from('Banco Secreto'))).toBe(false)
    const backup = (await (await bd()).consulta('SELECT dados FROM espacos_backups WHERE id_espaco = $1', [idEspaco])).rows[0]
    expect(estaCifrado(new Uint8Array(backup!.dados as Uint8Array))).toBe(true)

    // Sem a cache, volta a ler do Postgres e decifra.
    limparCacheEspacos()
    const { bytes } = await obterSnapshot(idEspaco)
    const SQL = await initSqlJs()
    const db = new SQL.Database(bytes)
    expect(db.exec('SELECT nome FROM Conta')[0]!.values[0]![0]).toBe('Banco Secreto')
  })

  it('cifra os dados antigos (em claro) e volta a cifrar ao trocar de chave', async () => {
    definirChaves()
    const { idEspaco } = await espacoComConta()
    expect((await dadosNaBd(idEspaco)).subarray(0, 16).equals(SQLITE)).toBe(true)

    const k1 = chave()
    definirChaves(k1)
    expect(await cifrarDadosPendentes(await bd())).toBe(2) // o espaço e o backup
    expect(estaCifrado(await dadosNaBd(idEspaco))).toBe(true)
    expect(await cifrarDadosPendentes(await bd())).toBe(0)

    // Nova chave, a antiga em PM_CHAVES_DADOS_ANTERIORES: volta a cifrar com a nova.
    const k2 = chave()
    definirChaves(k2, k1)
    expect(await cifrarDadosPendentes(await bd())).toBe(2)
    definirChaves(k2) // a antiga já não é precisa
    limparCacheEspacos()
    const SQL = await initSqlJs()
    const db = new SQL.Database((await obterSnapshot(idEspaco)).bytes)
    expect(db.exec('SELECT nome FROM Conta')[0]!.values[0]![0]).toBe('Banco Secreto')
  })
})
