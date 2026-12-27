/**
 * Nome do dispositivo, detetado sem perguntar nada: o modelo quando o browser o
 * diz (Chrome no Android, ex.: «Pixel 8») e, nos outros casos, o tipo de aparelho.
 */
export function tipoDeDispositivo(userAgent: string, pontosDeToque = 0): string {
  if (/ipad/i.test(userAgent)) return 'iPad'
  if (/iphone|ipod/i.test(userAgent)) return 'iPhone'
  if (/android/i.test(userAgent)) return 'Android'
  // O Safari do iPad apresenta-se como Mac, mas só o iPad tem ecrã tátil.
  if (/mac os|macintosh/i.test(userAgent)) return pontosDeToque > 1 ? 'iPad' : 'Mac'
  if (/windows/i.test(userAgent)) return 'Windows'
  if (/cros/i.test(userAgent)) return 'Chromebook'
  if (/linux/i.test(userAgent)) return 'Linux'
  return ''
}

type DadosUserAgent = { getHighEntropyValues?: (dicas: string[]) => Promise<{ model?: string }> }

export async function nomeDispositivo(): Promise<string> {
  if (typeof navigator === 'undefined') return ''
  try {
    const dados = (navigator as Navigator & { userAgentData?: DadosUserAgent }).userAgentData
    const modelo = (await dados?.getHighEntropyValues?.(['model']))?.model?.trim()
    if (modelo) return modelo.slice(0, 60)
  } catch {
    // o browser recusou: fica o tipo de aparelho
  }
  return tipoDeDispositivo(navigator.userAgent, navigator.maxTouchPoints)
}
