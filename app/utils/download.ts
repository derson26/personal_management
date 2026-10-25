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
