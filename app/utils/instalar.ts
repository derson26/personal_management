import { tipoDeDispositivo } from './dispositivo'

export const PLATAFORMAS = ['android', 'iphone', 'computador'] as const

/** Em que grupo da página Instalar fica este dispositivo. */
export function plataformaDeInstalacao(userAgent: string, pontosDeToque = 0): (typeof PLATAFORMAS)[number] {
  const tipo = tipoDeDispositivo(userAgent, pontosDeToque)
  if (tipo === 'Android') return 'android'
  return tipo === 'iPhone' || tipo === 'iPad' ? 'iphone' : 'computador'
}
