/**
 * Sinalização P2P (aperto de mão WebRTC).
 *
 * Dois dispositivos emparelhados entram na mesma "sala" (o código do par) e
 * trocam as credenciais WebRTC (SDP + ICE) através deste canal efémero. Depois
 * do aperto de mão, a ligação passa a ser direta (P2P) e o WebSocket fecha.
 */

import { estaoEmparelhados } from '../../utils/conexoes'

type MensagemSinalizacao =
  | { tipo: 'entrar'; sala: string; dispositivo?: string }
  | { tipo: 'oferta'; sdp: unknown }
  | { tipo: 'resposta'; sdp: unknown }
  | { tipo: 'ice'; candidato: unknown }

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

    // Mensagens de sinalização (oferta/resposta/ICE): reencaminha para o par.
    if (dados.tipo === 'oferta' || dados.tipo === 'resposta' || dados.tipo === 'ice') {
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
