/**
 * Notificações push deste dispositivo: avisam de uma mensagem nova com a app fechada.
 *
 * A escolha é por dispositivo e por conta (`localStorage`); a subscrição vive no
 * browser e, no servidor, ligada à sessão. Precisa do service worker, por isso não
 * está disponível em desenvolvimento.
 */
export type EstadoNotificacoes =
  | 'a-ver'
  /** O browser não suporta (ou não há service worker). */
  | 'indisponivel'
  /** iPhone/iPad: só com a app instalada no ecrã principal. */
  | 'instalar'
  /** A pessoa recusou a autorização no browser. */
  | 'bloqueadas'
  | 'desligadas'
  | 'ligadas'

const CHAVE = 'pm.notificacoes'

function lerEscolha(): string | null {
  try {
    return localStorage.getItem(CHAVE)
  } catch {
    return null
  }
}
function gravarEscolha(id: number | null): void {
  try {
    if (id == null) localStorage.removeItem(CHAVE)
    else localStorage.setItem(CHAVE, String(id))
  } catch {
    // sem armazenamento: volta a perguntar da próxima vez
  }
}

function ehIos(): boolean {
  return /iphone|ipad/i.test(navigator.userAgent) || (/mac os/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1)
}

/** Registo do service worker (na 1.ª visita ainda pode estar a instalar-se). */
async function registo(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolver) => setTimeout(() => resolver(null), 5000)),
  ])
}

const bytesDaChave = (chave: string) =>
  Uint8Array.from(atob(chave.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))

/** Subscrição do browser com a chave atual do servidor (refeita se a chave mudou). */
async function subscrever(r: ServiceWorkerRegistration): Promise<PushSubscription> {
  const { chave } = await $fetch<{ chave: string }>('/api/notificacoes/chave')
  const bytes = bytesDaChave(chave)
  const atual = await r.pushManager.getSubscription()
  if (atual) {
    const usada = atual.options.applicationServerKey
    if (usada && String(new Uint8Array(usada)) === String(bytes)) return atual
    await atual.unsubscribe()
  }
  return r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes })
}

/** Fecha os avisos das mensagens (ou da chamada) de um contacto, que já se estão a ver. */
export async function fecharAvisos(idContacto: number, tipo: 'mensagens' | 'chamada' = 'mensagens'): Promise<void> {
  nativo()?.fecharAvisos(`${tipo}-${idContacto}`)
  try {
    const r = await navigator.serviceWorker?.getRegistration()
    for (const n of (await r?.getNotifications({ tag: `${tipo}-${idContacto}` })) ?? []) n.close()
  } catch {
    // sem suporte
  }
}

export function useNotificacoes() {
  const estado = useState<EstadoNotificacoes>('pm.notificacoes.estado', () => 'a-ver')
  const { conta } = useConta()
  const { lingua } = useI18n()

  async function gravarNoServidor(r: ServiceWorkerRegistration): Promise<void> {
    const subscricao = (await subscrever(r)).toJSON()
    await $fetch('/api/notificacoes/ativar', { method: 'POST', body: { subscricao, lingua: lingua.value } })
  }

  /** App Android: o aviso faz tocar o telemóvel, sem service worker. */
  async function gravarNativo(ponte: NonNullable<ReturnType<typeof nativo>>, perguntar: boolean): Promise<EstadoNotificacoes> {
    const { token, erro } = await registoNativo(ponte, perguntar)
    if (erro === 'bloqueadas') return 'bloqueadas'
    if (erro === 'indisponivel') return 'indisponivel'
    if (!token) throw new Error('Não foi possível ativar as notificações neste dispositivo.')
    await $fetch('/api/notificacoes/ativar-nativo', { method: 'POST', body: { token, lingua: lingua.value } })
    return 'ligadas'
  }

  /** Vê o estado neste dispositivo e, se estiverem ligadas, confirma-as no servidor. */
  async function verificar(): Promise<void> {
    const id = conta.value?.utilizador.id
    if (!id) return
    const ponte = nativo()
    if (ponte) {
      const escolhida = lerEscolha() === String(id)
      estado.value = !escolhida ? 'desligadas' : ponte.avisosAutorizados() ? 'ligadas' : 'bloqueadas'
      if (estado.value !== 'ligadas' || !navigator.onLine) return
      try {
        estado.value = await gravarNativo(ponte, false)
      } catch {
        // sem rede: confirma-se no próximo arranque
      }
      return
    }
    if (!('PushManager' in window) || !('Notification' in window)) {
      estado.value = ehIos() ? 'instalar' : 'indisponivel'
      return
    }
    if (Notification.permission === 'denied') {
      estado.value = 'bloqueadas'
      return
    }
    const r = await registo()
    if (!r) {
      estado.value = 'indisponivel'
      return
    }
    if (Notification.permission !== 'granted' || lerEscolha() !== String(id)) {
      estado.value = 'desligadas'
      return
    }
    estado.value = 'ligadas'
    if (!navigator.onLine) return
    try {
      await gravarNoServidor(r)
    } catch (e) {
      // Sem rede fica ligada e confirma-se no próximo arranque; recusada pelo servidor
      // ou pelo browser, este dispositivo não recebe nada: volta a pedir para ativar.
      const codigo = (e as { statusCode?: number })?.statusCode
      if (e instanceof DOMException || codigo === 400) estado.value = 'desligadas'
    }
  }

  /** Tem de ser chamado por um toque: o browser pergunta à pessoa se autoriza. */
  async function ativar(): Promise<void> {
    const id = conta.value?.utilizador.id
    if (!id) return
    const ponte = nativo()
    if (ponte) {
      estado.value = await gravarNativo(ponte, true)
      if (estado.value === 'ligadas') gravarEscolha(id)
      return
    }
    const resposta = await Notification.requestPermission()
    if (resposta !== 'granted') {
      estado.value = resposta === 'denied' ? 'bloqueadas' : 'desligadas'
      return
    }
    const r = await registo()
    if (!r) {
      estado.value = 'indisponivel'
      return
    }
    try {
      await gravarNoServidor(r)
    } catch (e) {
      // Os erros do próprio browser (em inglês) não ajudam ninguém; os do servidor sim.
      throw e instanceof DOMException ? new Error('Não foi possível ativar as notificações neste dispositivo.') : e
    }
    gravarEscolha(id)
    estado.value = 'ligadas'
  }

  async function desativar(): Promise<void> {
    await $fetch('/api/notificacoes/desativar', { method: 'POST' })
    gravarEscolha(null)
    estado.value = 'desligadas'
    if (nativo()) return
    const r = await registo()
    await (await r?.pushManager.getSubscription())?.unsubscribe()
  }

  /** Pede ao servidor um aviso de teste para este dispositivo. */
  async function testar(): Promise<void> {
    const r = nativo() ? null : await registo()
    if (r) await gravarNoServidor(r)
    await $fetch('/api/notificacoes/testar', { method: 'POST' })
  }

  return { estado, verificar, ativar, desativar, testar }
}
