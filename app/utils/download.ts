/**
 * Descarrega bytes no browser como um ficheiro (cria um Blob e clica num link).
 */
export function descarregar(bytes: Uint8Array, nome: string, tipo: string): void {
  const blob = new Blob([bytes as BlobPart], { type: tipo })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = nome
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/**
 * Abre a janela de impressão do browser com um PDF: carrega-o num iframe
 * escondido (a CSP permite `frame-src blob:`) e chama `print()`. Se o browser
 * não o deixar (ex.: alguns telemóveis), abre o PDF num separador novo, de onde
 * se imprime ou partilha.
 */
export function imprimirPdf(bytes: Uint8Array): void {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const abrirSeparador = () => {
    window.open(url, '_blank', 'noopener')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.right = '0'
  iframe.style.bottom = '0'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.setAttribute('aria-hidden', 'true')
  iframe.onload = () => {
    try {
      iframe.contentWindow?.focus()
      iframe.contentWindow?.print()
    } catch {
      abrirSeparador()
    }
    // Remove o iframe mais tarde (a janela de impressão pode ficar aberta).
    setTimeout(() => {
      iframe.remove()
      URL.revokeObjectURL(url)
    }, 60_000)
  }
  iframe.src = url
  document.body.appendChild(iframe)
}
