/**
 * Conta com sessão iniciada, os seus espaços e o espaço atual.
 *
 * A sessão vive num cookie httpOnly (o JavaScript não o vê). Para a app abrir
 * sem internet, guarda-se no `localStorage` só o resumo da conta (nome, email,
 * espaços) — nunca a password nem o token. Sem internet a app mostra a última
 * fotografia de cada espaço, só para leitura.
 */
import { atualizarFotografia, definirEspaco, esquecerDados, obterVersaoLocal } from '~/db/cliente'
import { espacoInicial } from '~/utils/espaco-inicial'
import { comProgresso, faseProgresso } from '~/utils/progresso'
import {
  CHAVE_CONTA,
  CHAVE_CONTA_LOCAL,
  CHAVE_DISPOSITIVO_NOME,
  CHAVE_ESPACO,
  CHAVE_ESPACO_LOCAL,
} from '~/utils/chaves'

/** `admin` vê a página /admin; `passwordTemporaria` obriga a mudar a password. */
export type Utilizador = {
  id: number
  email: string
  nome: string
  papel?: 'admin' | 'user'
  passwordTemporaria?: boolean
}
export type Papel = 'dono' | 'membro'
/** `dono`: nome do dono (falta nas contas guardadas no dispositivo por versões antigas). */
export type Espaco = { id: number; nome: string; papel: Papel; versao: number; dono?: string }
export type ConvitePendente = { id: number; id_espaco: number; espaco: string; convidado_por: string }
export type Conta = {
  utilizador: Utilizador
  espacos: Espaco[]
  convites: ConvitePendente[]
  /** Último espaço escolhido pela conta, em qualquer dispositivo. */
  espacoAtual?: number | null
}

function lerLocal<T>(chave: string): T | null {
  try {
    const cru = localStorage.getItem(chave)
    return cru ? (JSON.parse(cru) as T) : null
  } catch {
    return null
  }
}

function gravarLocal(chave: string, valor: unknown): void {
  try {
    if (valor == null) localStorage.removeItem(chave)
    else localStorage.setItem(chave, JSON.stringify(valor))
  } catch {
    // armazenamento indisponível: a app continua (só perde o modo offline)
  }
}

/** Nome deste dispositivo (por omissão, o browser e o sistema). */
export function nomeDispositivo(): string {
  const guardado = typeof localStorage !== 'undefined' ? localStorage.getItem(CHAVE_DISPOSITIVO_NOME) : null
  if (guardado) return guardado
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
  const sistema = /iphone|ipad/i.test(ua)
    ? 'iPhone/iPad'
    : /android/i.test(ua)
      ? 'Android'
      : /mac os/i.test(ua)
        ? 'Mac'
        : /windows/i.test(ua)
          ? 'Windows'
          : /linux/i.test(ua)
            ? 'Linux'
            : 'Dispositivo'
  return sistema
}

export function guardarNomeDispositivo(nome: string): void {
  try {
    localStorage.setItem(CHAVE_DISPOSITIVO_NOME, nome.trim().slice(0, 60))
  } catch {
    // ignora
  }
}

export function estadoHttp(erro: unknown): number | undefined {
  const e = erro as { statusCode?: number; status?: number; response?: { status?: number } }
  return e?.statusCode ?? e?.status ?? e?.response?.status
}

export function useConta() {
  const conta = useState<Conta | null>(CHAVE_CONTA, () => null)
  const idEspaco = useState<number | null>(CHAVE_ESPACO, () => null)

  const espaco = computed(() => conta.value?.espacos.find((e) => e.id === idEspaco.value) ?? null)
  const ehDono = computed(() => espaco.value?.papel === 'dono')
  const ehAdmin = computed(() => conta.value?.utilizador.papel === 'admin')

  function aplicarConta(nova: Conta | null): void {
    conta.value = nova
    gravarLocal(CHAVE_CONTA_LOCAL, nova ? { ...nova, convites: [] } : null)
  }

  /**
   * Escolhe o espaço (ver `espacoInicial`) e abre a fotografia.
   *
   * - `esperarRede: false` (arranque): se já houver fotografia guardada, não
   *   espera pela versão mais recente — descarrega-a em segundo plano e as
   *   páginas re-leem quando chegar. Sem fotografia guardada espera sempre.
   * - `progresso`: intervalo (%) do indicador de progresso global para este passo.
   */
  async function escolherEspaco(
    preferido?: number | null,
    opcoes: { esperarRede?: boolean; progresso?: [number, number] } = {},
  ): Promise<void> {
    const [de, ate] = opcoes.progresso ?? [0, 100]
    const meio = de + (ate - de) * 0.3
    const espacos = conta.value?.espacos ?? []
    const guardado = preferido ?? lerLocal<number>(CHAVE_ESPACO_LOCAL)
    const escolhido = espacoInicial(espacos, guardado, conta.value?.espacoAtual)
    idEspaco.value = escolhido?.id ?? null
    gravarLocal(CHAVE_ESPACO_LOCAL, idEspaco.value)
    faseProgresso(de, meio)
    await definirEspaco(idEspaco.value)
    if (!escolhido || !navigator.onLine) return
    const temLocal = obterVersaoLocal() >= 0
    if (opcoes.esperarRede === false && temLocal) {
      void atualizarFotografia().catch(() => {})
      return
    }
    const fracao = faseProgresso(meio, ate)
    await atualizarFotografia(undefined, fracao).catch(() => {})
  }

  /** Carrega a conta guardada neste dispositivo (para arrancar offline). */
  function carregarLocal(): boolean {
    const guardada = lerLocal<Conta>(CHAVE_CONTA_LOCAL)
    if (guardada?.utilizador) conta.value = { ...guardada, convites: guardada.convites ?? [] }
    return !!conta.value
  }

  /**
   * Atualiza a conta a partir do servidor. Devolve false se a sessão expirou
   * (a app esquece a conta e volta ao ecrã de entrada).
   */
  async function atualizarConta(): Promise<boolean> {
    try {
      const nova = await $fetch<Conta>('/api/conta')
      aplicarConta(nova)
      // Dispositivos que já usavam um espaço partilhado antes de a escolha ficar na conta.
      if (nova.espacoAtual == null && espaco.value?.papel === 'membro') void guardarEspacoNaConta(espaco.value.id)
      return true
    } catch (erro) {
      if (estadoHttp(erro) === 401) {
        await terminarLocalmente()
        return false
      }
      return !!conta.value // sem rede: continua com a conta guardada
    }
  }

  async function entrar(email: string, password: string): Promise<void> {
    await $fetch('/api/conta/entrar', { method: 'POST', body: { email, password, dispositivo: nomeDispositivo() } })
    await comProgresso(null, async () => {
      faseProgresso(5, 25)
      await atualizarConta()
      await escolherEspaco(undefined, { progresso: [25, 100] })
    })
  }

  async function registar(email: string, password: string, nome: string): Promise<void> {
    await $fetch('/api/conta/registar', {
      method: 'POST',
      body: { email, password, nome, dispositivo: nomeDispositivo() },
    })
    await comProgresso(null, async () => {
      faseProgresso(5, 25)
      await atualizarConta()
      await escolherEspaco(undefined, { progresso: [25, 100] })
    })
  }

  async function terminarLocalmente(): Promise<void> {
    aplicarConta(null)
    idEspaco.value = null
    gravarLocal(CHAVE_ESPACO_LOCAL, null)
    await esquecerDados().catch(() => {})
  }

  /** Termina a sessão: no servidor e neste dispositivo (apaga as fotografias guardadas). */
  async function sair(): Promise<void> {
    await $fetch('/api/conta/sair', { method: 'POST', body: {} }).catch(() => {})
    await terminarLocalmente()
  }

  /** Guarda a escolha na conta, para os outros dispositivos abrirem no mesmo espaço. */
  async function guardarEspacoNaConta(id: number): Promise<void> {
    try {
      await $fetch('/api/conta/espaco', { method: 'POST', body: { id } })
      if (conta.value) aplicarConta({ ...conta.value, espacoAtual: id })
    } catch {
      // sem rede: a escolha fica só neste dispositivo
    }
  }

  async function mudarEspaco(id: number): Promise<void> {
    void guardarEspacoNaConta(id)
    await comProgresso(null, () => escolherEspaco(id, { progresso: [5, 100] }))
  }

  return {
    conta,
    idEspaco,
    espaco,
    ehDono,
    ehAdmin,
    carregarLocal,
    atualizarConta,
    aplicarConta,
    escolherEspaco,
    entrar,
    registar,
    sair,
    mudarEspaco,
  }
}
