/**
 * Desde o TypeScript 5.7, `Uint8Array` é genérico no buffer
 * (`Uint8Array<ArrayBufferLike>`) e a Web Crypto só aceita
 * `Uint8Array<ArrayBuffer>`. Esta função devolve a mesma vista quando já é
 * sobre um `ArrayBuffer` (o caso normal) e só copia quando não é (ex.:
 * `SharedArrayBuffer`).
 */
export function paraBuffer(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return bytes.buffer instanceof ArrayBuffer
    ? (bytes as Uint8Array<ArrayBuffer>)
    : new Uint8Array(bytes)
}
