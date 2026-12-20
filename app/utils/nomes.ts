/**
 * Separa um nome completo em nome próprio (a primeira palavra) e apelido (o
 * resto). A BD guarda só um campo `nome`, por isso o apelido é o que vem depois
 * da primeira palavra; sem apelido fica vazio.
 */
export function separarNome(completo: string | null | undefined): { nome: string; apelido: string } {
  const partes = String(completo ?? '').trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return { nome: '', apelido: '' }
  return { nome: partes[0]!, apelido: partes.slice(1).join(' ') }
}
