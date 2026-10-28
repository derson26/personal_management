import type { H3Event } from 'h3'
import geoip from 'geoip-lite'

/** IP real do cliente (considera o proxy do Render via x-forwarded-for). */
export function ipDoCliente(evento: H3Event): string {
  const req = evento.node.req
  const xff = req.headers['x-forwarded-for']
  if (typeof xff === 'string' && xff) return xff.split(',')[0].trim()
  const real = req.headers['x-real-ip']
  if (typeof real === 'string' && real) return real.trim()
  return req.socket?.remoteAddress ?? ''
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

/** Código ISO do país (ex.: "PT") a partir do IP, ou '' se não for possível. */
export function paisDoIp(ip: string): string {
  if (!ip) return ''
  const geo = geoip.lookup(ip)
  return geo?.country ?? ''
}
