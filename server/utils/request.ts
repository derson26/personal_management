import type { H3Event } from 'h3'

/**
 * IP para o limite de pedidos. O primeiro valor do `x-forwarded-for` é escrito
 * pelo cliente (falsificável); o último foi acrescentado pelo proxy à frente
 * da app (Render), por isso é o que conta para limitar abusos.
 */
export function ipParaLimite(evento: H3Event): string {
  const xff = evento.node.req.headers['x-forwarded-for']
  if (typeof xff === 'string' && xff) {
    const partes = xff.split(',').map((p) => p.trim()).filter(Boolean)
    const ultimo = partes[partes.length - 1]
    if (ultimo) return ultimo
  }
  return evento.node.req.socket?.remoteAddress ?? ''
}

/** Nome amigável do browser a partir do user-agent. */
export function browserDoCliente(evento: H3Event): string {
  const ua = (evento.node.req.headers['user-agent'] ?? '').toString().toLowerCase()
  if (!ua) return ''
  if (ua.includes('edg/')) return 'Edge'
  if (ua.includes('opr/') || ua.includes('opera')) return 'Opera'
  if (ua.includes('crios/')) return 'Chrome (iOS)'
  if (ua.includes('chrome/') || ua.includes('chromium/')) return 'Chrome'
  if (ua.includes('firefox/') || ua.includes('fxios/')) return 'Firefox'
  if (ua.includes('safari/')) return 'Safari'
  return ua.split(' ')[0] || 'Desconhecido'
}

/** Sistemas operativos que a página /admin conta. */
export const SISTEMAS = ['Android', 'iPhone/iPad', 'Windows', 'Mac', 'Linux'] as const

/**
 * Sistema operativo a partir do user-agent (o browser não diz o modelo exato).
 * O Safari do iPad apresenta-se como Mac, por isso esses iPads contam como Mac.
 */
export function sistemaDoUserAgent(userAgent: string): string {
  const ua = userAgent.toLowerCase()
  if (!ua) return ''
  if (ua.includes('android')) return 'Android'
  if (/iphone|ipad|ipod/.test(ua)) return 'iPhone/iPad'
  if (ua.includes('windows')) return 'Windows'
  if (ua.includes('mac os') || ua.includes('macintosh')) return 'Mac'
  if (ua.includes('linux') || ua.includes('cros')) return 'Linux'
  return 'Outro'
}

export function sistemaDoCliente(evento: H3Event): string {
  return sistemaDoUserAgent((evento.node.req.headers['user-agent'] ?? '').toString())
}
