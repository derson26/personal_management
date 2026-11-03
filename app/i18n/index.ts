/**
 * Internacionalização (i18n).
 *
 * Solução própria e leve: um dicionário de chaves (ponto-separadas) com as
 * traduções em 4 línguas. O português é a língua por omissão e a fonte de
 * verdade das chaves; as restantes línguas têm de traduzir todas as chaves
 * (o TypeScript garante isso).
 *
 * Cada língua vive no seu ficheiro (`pt.ts`, `en.ts`, `fr.ts`, `de.ts`) e o
 * mapa das mensagens de erro em `erros.ts`.
 */

import { de } from './de'
import { en } from './en'
import { fr } from './fr'
import { pt, type ChaveMensagem } from './pt'

export type Lingua = 'pt' | 'en' | 'fr' | 'de'

export const LINGUAS: { codigo: Lingua; nome: string; bandeira: string }[] = [
  { codigo: 'pt', nome: 'Português', bandeira: '🇵🇹' },
  { codigo: 'en', nome: 'English', bandeira: '🇬🇧' },
  { codigo: 'fr', nome: 'Français', bandeira: '🇫🇷' },
  { codigo: 'de', nome: 'Deutsch', bandeira: '🇩🇪' },
]

export function ehLingua(valor: unknown): valor is Lingua {
  return typeof valor === 'string' && (LINGUAS as { codigo: string }[]).some((l) => l.codigo === valor)
}

export type { ChaveMensagem }
export { MAPA_ERROS } from './erros'

export const mensagens: Record<Lingua, Record<ChaveMensagem, string>> = { pt, en, fr, de }
