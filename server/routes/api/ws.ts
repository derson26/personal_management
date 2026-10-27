/**
 * Retransmissão da sincronização (chave pública ECDH + eventos cifrados).
 *
 * Dois dispositivos emparelhados entram na mesma "sala" (o código do par) e
 * trocam mensagens através deste canal efémero. O servidor apenas retransmite
 * as mensagens ao outro par da sala — os dados de sincronização vão encriptados
 * ponta-a-ponta (AES-GCM) e o servidor não os lê nem guarda.
 */

import { estaoEmparelhados } from '../../utils/conexoes'

type MensagemSinalizacao =
  | { tipo: 'entrar'; sala: string; dispositivo?: string }
  | { tipo: string; [chave: string]: unknown }

// sala -> peers ligados; peer -> sala (para limpar no `close`).
const peersPorSala = new Map<string, Set<object>>()
const salaPorPeer = new WeakMap<object, string>()

function enviar(peer: object, dados: unknown): void {
  ;(peer as { send(data: string): void }).send(JSON.stringify(dados))
}

export default defineWebSocketHandler({
  message(peer, message) {
    let dados: MensagemSinalizacao
    try {
      dados = JSON.parse(message.text())
    } catch {
      return
    }

    if (dados.tipo === 'entrar') {
      const sala = dados.sala
      if (!sala) return

      // Segurança: só permite entrar se o dispositivo fizer parte da sala e os
      // dois dispositivos estiverem realmente emparelhados (evita que um terceiro
      // entre numa sala só por conhecer os códigos).
      const [a, b] = sala.split(':')
      const dispositivo = dados.dispositivo ?? ''
      if (!a || !b || a === b) return
      if (dispositivo !== a && dispositivo !== b) return
      if (!estaoEmparelhados(a, b)) return

      salaPorPeer.set(peer, sala)
      let conjunto = peersPorSala.get(sala)
      if (!conjunto) {
        conjunto = new Set()
        peersPorSala.set(sala, conjunto)
      }
      conjunto.add(peer)

      // Se já houver um par na sala, avisa ambos.
      const outro = [...conjunto].find((p) => p !== peer)
      if (outro) {
        enviar(outro, { tipo: 'par-encontrado' })
        enviar(peer, { tipo: 'par-encontrado' })
      }
      return
    }

    // Qualquer mensagem que não seja 'entrar' é retransmitida ao par na sala
    // (chave pública ECDH, eventos cifrados, bloqueio de escrita, sync…).
    if (dados.tipo !== 'entrar') {
      const sala = salaPorPeer.get(peer)
      if (!sala) return
      const conjunto = peersPorSala.get(sala)
      if (!conjunto) return
      for (const outro of conjunto) {
        if (outro !== peer) enviar(outro, dados)
      }
    }
  },

  close(peer) {
    const sala = salaPorPeer.get(peer)
    if (!sala) return
    salaPorPeer.delete(peer)
    const conjunto = peersPorSala.get(sala)
    if (conjunto) {
      conjunto.delete(peer)
      for (const outro of conjunto) enviar(outro, { tipo: 'par-saiu' })
      if (conjunto.size === 0) peersPorSala.delete(sala)
    }
  },
})
