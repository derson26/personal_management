/** Pede o microfone (tem de vir de um toque: o browser pergunta à pessoa se autoriza). */
export async function pedirMicrofone(): Promise<MediaStream> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    })
  } catch (e) {
    const recusado = (e as DOMException)?.name === 'NotAllowedError'
    throw new Error(recusado ? 'Autoriza o microfone no browser para falar.' : 'Não foi possível usar o microfone.', { cause: e })
  }
}

export const largarMicrofone = (som: MediaStream | null): void => som?.getTracks().forEach((f) => f.stop())
