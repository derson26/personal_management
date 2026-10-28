/**
 * Internacionalização (i18n).
 *
 * Solução própria e leve: um dicionário de chaves (ponto-separadas) com as
 * traduções em 4 línguas. O português é a língua por omissão e a fonte de
 * verdade das chaves; as restantes línguas têm de traduzir todas as chaves
 * (o TypeScript garante isso).
 */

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

// --- Português (fonte de verdade) ------------------------------------------
const pt = {
  // Marca
  'marca.nome': 'Personal Management',
  'marca.tagline': 'Gestão financeira pessoal',

  // Navegação
  'nav.menu': 'Menu',
  'nav.painel': 'Painel',
  'nav.plano': 'Plano',
  'nav.contas': 'Contas',
  'nav.gastos': 'Gastos',
  'nav.rendimentos': 'Rendimentos',
  'nav.desafios': 'Desafios',
  'nav.seguranca': 'Segurança',
  'nav.backup': 'Backup',
  'nav.conexao': 'Conexão',
  'nav.informacao': 'Informação',
  'nav.atualizar': 'Atualizar',
  'nav.bloquear': 'Bloquear',
  'nav.definirPin': 'Definir / alterar PIN',
  'nav.lingua': 'Idioma',

  // Layout
  'layout.semInternet':
    'Sem internet — modo só-leitura. A escrita fica disponível quando voltares a ter ligação.',

  // Ações comuns
  'comum.salvar': 'Salvar',
  'comum.cancelar': 'Cancelar',
  'comum.editar': 'Editar',
  'comum.remover': 'Remover',
  'comum.confirmar': 'Confirmar',
  'comum.voltar': 'Voltar',
  'comum.fechar': 'Fechar',
} satisfies Record<string, string>

export type ChaveMensagem = keyof typeof pt

// --- Traduções -------------------------------------------------------------
const en: Record<ChaveMensagem, string> = {
  'marca.nome': 'Personal Management',
  'marca.tagline': 'Personal finance management',

  'nav.menu': 'Menu',
  'nav.painel': 'Dashboard',
  'nav.plano': 'Plan',
  'nav.contas': 'Accounts',
  'nav.gastos': 'Expenses',
  'nav.rendimentos': 'Income',
  'nav.desafios': 'Challenges',
  'nav.seguranca': 'Security',
  'nav.backup': 'Backup',
  'nav.conexao': 'Connection',
  'nav.informacao': 'Information',
  'nav.atualizar': 'Refresh',
  'nav.bloquear': 'Lock',
  'nav.definirPin': 'Set / change PIN',
  'nav.lingua': 'Language',

  'layout.semInternet':
    'Offline — read-only mode. Writing becomes available once you are connected again.',

  'comum.salvar': 'Save',
  'comum.cancelar': 'Cancel',
  'comum.editar': 'Edit',
  'comum.remover': 'Remove',
  'comum.confirmar': 'Confirm',
  'comum.voltar': 'Back',
  'comum.fechar': 'Close',
}

const fr: Record<ChaveMensagem, string> = {
  'marca.nome': 'Personal Management',
  'marca.tagline': 'Gestion financière personnelle',

  'nav.menu': 'Menu',
  'nav.painel': 'Tableau de bord',
  'nav.plano': 'Plan',
  'nav.contas': 'Comptes',
  'nav.gastos': 'Dépenses',
  'nav.rendimentos': 'Revenus',
  'nav.desafios': 'Défis',
  'nav.seguranca': 'Sécurité',
  'nav.backup': 'Sauvegarde',
  'nav.conexao': 'Connexion',
  'nav.informacao': 'Informations',
  'nav.atualizar': 'Actualiser',
  'nav.bloquear': 'Verrouiller',
  'nav.definirPin': 'Définir / modifier le code',
  'nav.lingua': 'Langue',

  'layout.semInternet':
    'Hors ligne — mode lecture seule. L\u2019écriture sera disponible dès que vous serez reconnecté.',

  'comum.salvar': 'Enregistrer',
  'comum.cancelar': 'Annuler',
  'comum.editar': 'Modifier',
  'comum.remover': 'Supprimer',
  'comum.confirmar': 'Confirmer',
  'comum.voltar': 'Retour',
  'comum.fechar': 'Fermer',
}

const de: Record<ChaveMensagem, string> = {
  'marca.nome': 'Personal Management',
  'marca.tagline': 'Persönliche Finanzverwaltung',

  'nav.menu': 'Menü',
  'nav.painel': 'Übersicht',
  'nav.plano': 'Plan',
  'nav.contas': 'Konten',
  'nav.gastos': 'Ausgaben',
  'nav.rendimentos': 'Einnahmen',
  'nav.desafios': 'Herausforderungen',
  'nav.seguranca': 'Sicherheit',
  'nav.backup': 'Backup',
  'nav.conexao': 'Verbindung',
  'nav.informacao': 'Informationen',
  'nav.atualizar': 'Aktualisieren',
  'nav.bloquear': 'Sperren',
  'nav.definirPin': 'PIN festlegen / ändern',
  'nav.lingua': 'Sprache',

  'layout.semInternet':
    'Offline — schreibgeschützter Modus. Schreiben ist wieder verfügbar, sobald du verbunden bist.',

  'comum.salvar': 'Speichern',
  'comum.cancelar': 'Abbrechen',
  'comum.editar': 'Bearbeiten',
  'comum.remover': 'Entfernen',
  'comum.confirmar': 'Bestätigen',
  'comum.voltar': 'Zurück',
  'comum.fechar': 'Schließen',
}

export const mensagens: Record<Lingua, Record<ChaveMensagem, string>> = { pt, en, fr, de }
