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
  'comum.pin': 'PIN',
  'comum.pinAtual': 'PIN atual',
  'comum.novoPin': 'Novo PIN',

  // Entrar / desbloquear
  'entrar.titulo': 'Entrar',
  'entrar.cabecalho': 'Desbloquear',
  'entrar.subtituloEntrar': 'Introduz o PIN para acederes aos teus dados.',
  'entrar.subtituloRecuperar': 'Introduz a chave mestre que guardaste ao definir o PIN.',
  'entrar.subtituloNovoPin': 'Define um PIN novo para voltar a aceder.',
  'entrar.entrar': 'Entrar',
  'entrar.verificar': 'A verificar…',
  'entrar.esqueciPin': 'Esqueci o PIN',
  'entrar.chaveMestre': 'Chave mestre',
  'entrar.placeholderChave': 'ex.: a1b2c3d4e5f6…',
  'entrar.recuperar': 'Recuperar',
  'entrar.aRecuperar': 'A recuperar…',
  'entrar.definirNovoPin': 'Definir novo PIN',
  'entrar.aDefinir': 'A definir…',
  'entrar.erroPinSeis': 'O PIN deve ter exatamente 6 algarismos.',
  'entrar.erroPinsNaoCoincidem': 'Os PINs não coincidem.',

  // Segurança
  'seguranca.titulo': 'Segurança',
  'seguranca.descricao':
    'O PIN protege a base de dados local com encriptação <code>AES-GCM</code> (chave derivada via <code>PBKDF2</code>; o PIN nunca é guardado).',
  'seguranca.descricaoDesbloqueio': 'O desbloqueio é pedido no início de cada sessão do browser.',
  'seguranca.guardaChave': 'Guarda a tua chave mestre',
  'seguranca.descricaoChave':
    'Se esqueceres o PIN, precisas desta chave para recuperar o acesso aos teus dados. Guarda-a num sítio seguro — não a partilhes.',
  'seguranca.copiar': 'Copiar',
  'seguranca.jaGuardei': 'Já guardei',
  'seguranca.alterarPin': 'Alterar PIN',
  'seguranca.definirPin': 'Definir PIN',
  'seguranca.badgeDefinido': 'definido',
  'seguranca.badgeSemPin': 'sem PIN',
  'seguranca.bloquearAgora': 'Bloquear agora',
  'seguranca.removerPin': 'Remover PIN',
  'seguranca.comoFunciona': 'Como funciona',
  'seguranca.comoFunciona1':
    'Sem PIN definido, a base de dados é guardada sem encriptação e a app abre diretamente no painel.',
  'seguranca.comoFunciona2':
    'Com PIN, a base de dados é encriptada no dispositivo e o middleware redireciona para <code>/entrar</code> até desbloqueares na sessão atual do browser.',
  'seguranca.comoFunciona3':
    'O PIN nunca é guardado: para desbloquear, deriva-se a chave e tenta-se desencriptar. Se o PIN estiver errado, a desencriptação falha.',
  'seguranca.sucessoChaveCopiada': 'Chave mestre copiada.',
  'seguranca.erroCopiar': 'Não foi possível copiar. Copia manualmente.',
  'seguranca.sucessoPinAlterado': 'PIN alterado.',
  'seguranca.sucessoPinDefinido': 'PIN definido.',
  'seguranca.sucessoPinRemovido': 'PIN removido.',
  'seguranca.confirmarRemover': 'Remover o PIN? A app deixa de pedir desbloqueio.',

  // Backup
  'backup.titulo': 'Backup',
  'backup.descricao': 'Descarrega uma cópia da base de dados ou restaura uma cópia anterior.',
  'backup.fazerBackup': 'Fazer backup',
  'backup.descricaoFazer':
    'Descarrega um ficheiro <code>.db</code> com todos os dados: planos, contas, gastos, rendimentos, desafios, posições e movimentos.',
  'backup.descarregarBackup': 'Descarregar backup',
  'backup.aDescarregar': 'A descarregar…',
  'backup.relatorioPdf': 'Relatório de saldos bancários (PDF)',
  'backup.backupAutomatico': 'Backup automático',
  'backup.descricaoAutomatico':
    'A app faz um snapshot automático em segundo plano. Aqui fica o registo do último backup.',
  'backup.semBackups': 'Ainda não há backups automáticos registados.',
  'backup.ultimoBackup': 'Último backup automático',
  'backup.restaurarBackup': 'Restaurar backup',
  'backup.descricaoRestaurar':
    'Substitui a base de dados atual pelo conteúdo de um ficheiro <code>.db</code> de backup. Esta operação é <strong>irreversível</strong> para os dados atuais.',
  'backup.ficheiro': 'Ficheiro de backup',
  'backup.aRestaurar': 'A restaurar…',
  'backup.apagarBase': 'Apagar base de dados',
  'backup.descricaoApagar':
    'Apaga todos os dados e cria uma base de dados nova e vazia (aplicando o esquema base). Esta operação é <strong>irreversível</strong>.',
  'backup.aApagar': 'A apagar…',
  'backup.apagarCriar': 'Apagar e criar nova base de dados',
  'backup.apagarManterContas': 'Apagar mas manter dados da conta bancária…',
  'backup.descricaoManter':
    'Mantém o <strong>nome, IBAN e tipo</strong> das contas. Escolhe o que fazer com o saldo e o extrato:',
  'backup.manterSaldo': 'Manter saldo e extrato',
  'backup.zerarContas': 'Zerar as contas (só nome/IBAN)',
  'backup.sucessoDescarregado': 'Backup descarregado.',
  'backup.erroEscolher': 'Escolhe primeiro o ficheiro de backup.',
  'backup.confirmarRestaurar':
    'Restaurar este backup? Os dados atuais serão substituídos pelos dados do ficheiro.',
  'backup.sucessoRestaurado': 'Backup restaurado ({contas} conta(s)). A recarregar…',
  'backup.confirmarApagar':
    'Apagar TODOS os dados e criar uma base de dados nova e vazia? Esta operação é irreversível.',
  'backup.sucessoApagado': 'Base de dados apagada e recriada. A recarregar…',
  'backup.confirmarZerar':
    'Apagar tudo e ZERAR as contas bancárias (mantendo apenas nome/IBAN)? Esta operação é irreversível.',
  'backup.confirmarManter':
    'Apagar tudo, mantendo as contas bancárias com saldo e extrato? Esta operação é irreversível.',
  'backup.sucessoManter': 'Dados apagados mantendo as contas bancárias. A recarregar…',

  // Informação
  'informacao.titulo': 'Informação',
  'informacao.subtitulo': 'Sobre esta aplicação, o seu autor e o seu propósito.',
  'informacao.oQueE': 'O que é',
  'informacao.oQueETexto':
    'A <strong>Personal Management</strong> é uma aplicação de finanças pessoais <strong>offline-first</strong>: os teus dados — contas, planos, gastos, rendimentos e desafios — ficam guardados <strong>no teu dispositivo</strong>, nunca num servidor. Tudo é protegido por encriptação <code>AES-GCM</code>, e podes bloquear o acesso com um PIN.',
  'informacao.autor': 'Autor',
  'informacao.autorTexto': 'Esta aplicação foi criada por <strong>Derson Ussuale</strong>.',
  'informacao.contactos': 'Contactos',
  'informacao.email': 'Email',
  'informacao.objetivo': 'Objetivo',
  'informacao.objetivo1':
    'Nasceu de uma necessidade pessoal: ajudar-me a mim próprio a organizar e a ter maior controlo das minhas finanças. Ao longo do caminho, percebi que esse controlo podia ser útil a mais gente — por isso, partilho-a com todas as pessoas interessadas em ter maior controlo das suas finanças pessoais.',
  'informacao.objetivo2':
    'Um desses objetivos é o <strong>FIRE</strong> (<em>Financial Independence, Retire Early</em>): um movimento cultural muito popular cujo objetivo é acumular património agressivamente para atingir a independência financeira e a reforma antecipada.',
  'informacao.privacidade': 'Privacidade',
  'informacao.privacidade1': '<strong>Esta aplicação não utiliza cookies nem recolhe dados pessoais.</strong>',
  'informacao.privacidade2':
    'Não há contas, rastreio nem publicidade: toda a tua informação fica guardada no <strong>teu dispositivo</strong>, protegida por encriptação <code>AES-GCM</code>. Se emparelhares dispositivos, a sincronização passa por uma base central cifrada em repouso. Podes apagar tudo a qualquer momento através da página de Backup.',
  'informacao.termos': 'Termos de utilização',
  'informacao.termos1':
    'A <strong>Personal Management</strong> é fornecida «tal como está», sem garantias. É uma ferramenta de apoio à gestão das tuas finanças pessoais — não é um serviço de aconselhamento financeiro.',
  'informacao.termos2':
    'És responsável por guardar a tua chave mestre e por manter o acesso aos teus dados. Como a informação fica apenas no teu dispositivo, recomendamos que faças cópias de segurança regulares através da página de Backup.',
  'informacao.rodape': '© 2026 Derson Ussuale · Personal Management v0.1.0',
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
  'comum.pin': 'PIN',
  'comum.pinAtual': 'Current PIN',
  'comum.novoPin': 'New PIN',

  'entrar.titulo': 'Sign in',
  'entrar.cabecalho': 'Unlock',
  'entrar.subtituloEntrar': 'Enter your PIN to access your data.',
  'entrar.subtituloRecuperar': 'Enter the master key you saved when setting the PIN.',
  'entrar.subtituloNovoPin': 'Set a new PIN to regain access.',
  'entrar.entrar': 'Sign in',
  'entrar.verificar': 'Checking…',
  'entrar.esqueciPin': 'I forgot my PIN',
  'entrar.chaveMestre': 'Master key',
  'entrar.placeholderChave': 'e.g. a1b2c3d4e5f6…',
  'entrar.recuperar': 'Recover',
  'entrar.aRecuperar': 'Recovering…',
  'entrar.definirNovoPin': 'Set new PIN',
  'entrar.aDefinir': 'Setting…',
  'entrar.erroPinSeis': 'The PIN must have exactly 6 digits.',
  'entrar.erroPinsNaoCoincidem': 'The PINs do not match.',

  'seguranca.titulo': 'Security',
  'seguranca.descricao':
    'The PIN protects the local database with <code>AES-GCM</code> encryption (key derived via <code>PBKDF2</code>; the PIN is never stored).',
  'seguranca.descricaoDesbloqueio': 'Unlocking is requested at the start of each browser session.',
  'seguranca.guardaChave': 'Save your master key',
  'seguranca.descricaoChave':
    'If you forget the PIN, you need this key to recover access to your data. Keep it somewhere safe — do not share it.',
  'seguranca.copiar': 'Copy',
  'seguranca.jaGuardei': 'I saved it',
  'seguranca.alterarPin': 'Change PIN',
  'seguranca.definirPin': 'Set PIN',
  'seguranca.badgeDefinido': 'set',
  'seguranca.badgeSemPin': 'no PIN',
  'seguranca.bloquearAgora': 'Lock now',
  'seguranca.removerPin': 'Remove PIN',
  'seguranca.comoFunciona': 'How it works',
  'seguranca.comoFunciona1':
    'Without a PIN, the database is stored unencrypted and the app opens directly on the dashboard.',
  'seguranca.comoFunciona2':
    'With a PIN, the database is encrypted on the device and the middleware redirects to <code>/entrar</code> until you unlock in the current browser session.',
  'seguranca.comoFunciona3':
    'The PIN is never stored: to unlock, the key is derived and decryption is attempted. If the PIN is wrong, decryption fails.',
  'seguranca.sucessoChaveCopiada': 'Master key copied.',
  'seguranca.erroCopiar': 'Could not copy. Copy it manually.',
  'seguranca.sucessoPinAlterado': 'PIN changed.',
  'seguranca.sucessoPinDefinido': 'PIN set.',
  'seguranca.sucessoPinRemovido': 'PIN removed.',
  'seguranca.confirmarRemover': 'Remove the PIN? The app will no longer ask to unlock.',

  'backup.titulo': 'Backup',
  'backup.descricao': 'Download a copy of the database or restore a previous copy.',
  'backup.fazerBackup': 'Make a backup',
  'backup.descricaoFazer':
    'Download a <code>.db</code> file with all your data: plans, accounts, expenses, income, challenges, positions and movements.',
  'backup.descarregarBackup': 'Download backup',
  'backup.aDescarregar': 'Downloading…',
  'backup.relatorioPdf': 'Bank balance report (PDF)',
  'backup.backupAutomatico': 'Automatic backup',
  'backup.descricaoAutomatico':
    'The app takes an automatic snapshot in the background. This shows the last backup record.',
  'backup.semBackups': 'No automatic backups recorded yet.',
  'backup.ultimoBackup': 'Last automatic backup',
  'backup.restaurarBackup': 'Restore backup',
  'backup.descricaoRestaurar':
    'Replaces the current database with the contents of a backup <code>.db</code> file. This operation is <strong>irreversible</strong> for the current data.',
  'backup.ficheiro': 'Backup file',
  'backup.aRestaurar': 'Restoring…',
  'backup.apagarBase': 'Delete database',
  'backup.descricaoApagar':
    'Deletes all data and creates a new, empty database (applying the base schema). This operation is <strong>irreversible</strong>.',
  'backup.aApagar': 'Deleting…',
  'backup.apagarCriar': 'Delete and create a new database',
  'backup.apagarManterContas': 'Delete but keep bank account data…',
  'backup.descricaoManter':
    'Keeps the <strong>name, IBAN and type</strong> of accounts. Choose what to do with the balance and statement:',
  'backup.manterSaldo': 'Keep balance and statement',
  'backup.zerarContas': 'Zero the accounts (name/IBAN only)',
  'backup.sucessoDescarregado': 'Backup downloaded.',
  'backup.erroEscolher': 'First choose the backup file.',
  'backup.confirmarRestaurar':
    'Restore this backup? The current data will be replaced by the file data.',
  'backup.sucessoRestaurado': 'Backup restored ({contas} account(s)). Reloading…',
  'backup.confirmarApagar':
    'Delete ALL data and create a new, empty database? This operation is irreversible.',
  'backup.sucessoApagado': 'Database deleted and recreated. Reloading…',
  'backup.confirmarZerar':
    'Delete everything and ZERO the bank accounts (keeping only name/IBAN)? This operation is irreversible.',
  'backup.confirmarManter':
    'Delete everything, keeping the bank accounts with balance and statement? This operation is irreversible.',
  'backup.sucessoManter': 'Data deleted keeping the bank accounts. Reloading…',

  'informacao.titulo': 'Information',
  'informacao.subtitulo': 'About this application, its author and its purpose.',
  'informacao.oQueE': 'What it is',
  'informacao.oQueETexto':
    '<strong>Personal Management</strong> is an <strong>offline-first</strong> personal finance app: your data — accounts, plans, expenses, income and challenges — is stored <strong>on your device</strong>, never on a server. Everything is protected by <code>AES-GCM</code> encryption, and you can lock access with a PIN.',
  'informacao.autor': 'Author',
  'informacao.autorTexto': 'This application was created by <strong>Derson Ussuale</strong>.',
  'informacao.contactos': 'Contacts',
  'informacao.email': 'Email',
  'informacao.objetivo': 'Purpose',
  'informacao.objetivo1':
    'It was born from a personal need: to help myself organise and gain more control over my finances. Along the way, I realised that this control could be useful to more people — so I share it with everyone interested in having more control over their personal finances.',
  'informacao.objetivo2':
    'One of those goals is <strong>FIRE</strong> (<em>Financial Independence, Retire Early</em>): a very popular cultural movement whose goal is to accumulate wealth aggressively to achieve financial independence and early retirement.',
  'informacao.privacidade': 'Privacy',
  'informacao.privacidade1': '<strong>This application does not use cookies or collect personal data.</strong>',
  'informacao.privacidade2':
    'There are no accounts, tracking or advertising: all your information stays <strong>on your device</strong>, protected by <code>AES-GCM</code> encryption. If you pair devices, synchronisation goes through a central database encrypted at rest. You can delete everything at any time via the Backup page.',
  'informacao.termos': 'Terms of use',
  'informacao.termos1':
    '<strong>Personal Management</strong> is provided "as is", without warranties. It is a support tool for managing your personal finances — it is not a financial advice service.',
  'informacao.termos2':
    'You are responsible for keeping your master key and for maintaining access to your data. As the information stays only on your device, we recommend making regular backups via the Backup page.',
  'informacao.rodape': '© 2026 Derson Ussuale · Personal Management v0.1.0',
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
  'comum.pin': 'Code PIN',
  'comum.pinAtual': 'Code actuel',
  'comum.novoPin': 'Nouveau code',

  'entrar.titulo': 'Connexion',
  'entrar.cabecalho': 'Déverrouiller',
  'entrar.subtituloEntrar': 'Saisis ton code pour accéder à tes données.',
  'entrar.subtituloRecuperar': 'Saisis la clé principale que tu as enregistrée lors de la définition du code.',
  'entrar.subtituloNovoPin': 'Définis un nouveau code pour retrouver l\u2019accès.',
  'entrar.entrar': 'Se connecter',
  'entrar.verificar': 'Vérification…',
  'entrar.esqueciPin': 'J\u2019ai oublié mon code',
  'entrar.chaveMestre': 'Clé principale',
  'entrar.placeholderChave': 'ex. : a1b2c3d4e5f6…',
  'entrar.recuperar': 'Récupérer',
  'entrar.aRecuperar': 'Récupération…',
  'entrar.definirNovoPin': 'Définir un nouveau code',
  'entrar.aDefinir': 'Définition…',
  'entrar.erroPinSeis': 'Le code doit comporter exactement 6 chiffres.',
  'entrar.erroPinsNaoCoincidem': 'Les codes ne correspondent pas.',

  'seguranca.titulo': 'Sécurité',
  'seguranca.descricao':
    'Le code protège la base de données locale avec le chiffrement <code>AES-GCM</code> (clé dérivée via <code>PBKDF2</code> ; le code n\u2019est jamais enregistré).',
  'seguranca.descricaoDesbloqueio': 'Le déverrouillage est demandé au début de chaque session du navigateur.',
  'seguranca.guardaChave': 'Enregistre ta clé principale',
  'seguranca.descricaoChave':
    'Si tu oublies le code, tu auras besoin de cette clé pour récupérer l\u2019accès à tes données. Garde-la en lieu sûr — ne la partage pas.',
  'seguranca.copiar': 'Copier',
  'seguranca.jaGuardei': 'Je l\u2019ai enregistrée',
  'seguranca.alterarPin': 'Modifier le code',
  'seguranca.definirPin': 'Définir le code',
  'seguranca.badgeDefinido': 'défini',
  'seguranca.badgeSemPin': 'sans code',
  'seguranca.bloquearAgora': 'Verrouiller maintenant',
  'seguranca.removerPin': 'Supprimer le code',
  'seguranca.comoFunciona': 'Comment ça marche',
  'seguranca.comoFunciona1':
    'Sans code défini, la base de données est enregistrée sans chiffrement et l\u2019application s\u2019ouvre directement sur le tableau de bord.',
  'seguranca.comoFunciona2':
    'Avec un code, la base de données est chiffrée sur l\u2019appareil et le middleware redirige vers <code>/entrar</code> jusqu\u2019au déverrouillage dans la session actuelle du navigateur.',
  'seguranca.comoFunciona3':
    'Le code n\u2019est jamais enregistré : pour déverrouiller, la clé est dérivée et le déchiffrement est tenté. Si le code est erroné, le déchiffrement échoue.',
  'seguranca.sucessoChaveCopiada': 'Clé principale copiée.',
  'seguranca.erroCopiar': 'Impossible de copier. Copie-la manuellement.',
  'seguranca.sucessoPinAlterado': 'Code modifié.',
  'seguranca.sucessoPinDefinido': 'Code défini.',
  'seguranca.sucessoPinRemovido': 'Code supprimé.',
  'seguranca.confirmarRemover': 'Supprimer le code ? L\u2019application ne demandera plus le déverrouillage.',

  'backup.titulo': 'Sauvegarde',
  'backup.descricao': 'Télécharge une copie de la base de données ou restaure une copie précédente.',
  'backup.fazerBackup': 'Faire une sauvegarde',
  'backup.descricaoFazer':
    'Télécharge un fichier <code>.db</code> avec toutes les données : plans, comptes, dépenses, revenus, défis, positions et mouvements.',
  'backup.descarregarBackup': 'Télécharger la sauvegarde',
  'backup.aDescarregar': 'Téléchargement…',
  'backup.relatorioPdf': 'Rapport des soldes bancaires (PDF)',
  'backup.backupAutomatico': 'Sauvegarde automatique',
  'backup.descricaoAutomatico':
    'L\u2019application prend un instantané automatique en arrière-plan. Voici l\u2019enregistrement de la dernière sauvegarde.',
  'backup.semBackups': 'Aucune sauvegarde automatique enregistrée pour l\u2019instant.',
  'backup.ultimoBackup': 'Dernière sauvegarde automatique',
  'backup.restaurarBackup': 'Restaurer la sauvegarde',
  'backup.descricaoRestaurar':
    'Remplace la base de données actuelle par le contenu d\u2019un fichier de sauvegarde <code>.db</code>. Cette opération est <strong>irréversible</strong> pour les données actuelles.',
  'backup.ficheiro': 'Fichier de sauvegarde',
  'backup.aRestaurar': 'Restauration…',
  'backup.apagarBase': 'Supprimer la base de données',
  'backup.descricaoApagar':
    'Supprime toutes les données et crée une nouvelle base vide (en appliquant le schéma de base). Cette opération est <strong>irréversible</strong>.',
  'backup.aApagar': 'Suppression…',
  'backup.apagarCriar': 'Supprimer et créer une nouvelle base de données',
  'backup.apagarManterContas': 'Supprimer mais conserver les données du compte bancaire…',
  'backup.descricaoManter':
    'Conserve le <strong>nom, l\u2019IBAN et le type</strong> des comptes. Choisis quoi faire du solde et de l\u2019extrait :',
  'backup.manterSaldo': 'Conserver le solde et l\u2019extrait',
  'backup.zerarContas': 'Mettre les comptes à zéro (nom/IBAN uniquement)',
  'backup.sucessoDescarregado': 'Sauvegarde téléchargée.',
  'backup.erroEscolher': 'Choisis d\u2019abord le fichier de sauvegarde.',
  'backup.confirmarRestaurar':
    'Restaurer cette sauvegarde ? Les données actuelles seront remplacées par celles du fichier.',
  'backup.sucessoRestaurado': 'Sauvegarde restaurée ({contas} compte(s)). Rechargement…',
  'backup.confirmarApagar':
    'Supprimer TOUTES les données et créer une nouvelle base vide ? Cette opération est irréversible.',
  'backup.sucessoApagado': 'Base de données supprimée et recréée. Rechargement…',
  'backup.confirmarZerar':
    'Tout supprimer et METTRE À ZÉRO les comptes bancaires (en ne gardant que nom/IBAN) ? Cette opération est irréversible.',
  'backup.confirmarManter':
    'Tout supprimer, en conservant les comptes bancaires avec solde et extrait ? Cette opération est irréversible.',
  'backup.sucessoManter': 'Données supprimées en conservant les comptes bancaires. Rechargement…',

  'informacao.titulo': 'Informations',
  'informacao.subtitulo': 'À propos de cette application, de son auteur et de son objectif.',
  'informacao.oQueE': 'Qu\u2019est-ce que c\u2019est',
  'informacao.oQueETexto':
    '<strong>Personal Management</strong> est une application de finances personnelles <strong>hors ligne d\u2019abord</strong> : tes données — comptes, plans, dépenses, revenus et défis — sont stockées <strong>sur ton appareil</strong>, jamais sur un serveur. Tout est protégé par un chiffrement <code>AES-GCM</code>, et tu peux verrouiller l\u2019accès avec un code.',
  'informacao.autor': 'Auteur',
  'informacao.autorTexto': 'Cette application a été créée par <strong>Derson Ussuale</strong>.',
  'informacao.contactos': 'Contacts',
  'informacao.email': 'E-mail',
  'informacao.objetivo': 'Objectif',
  'informacao.objetivo1':
    'Elle est née d\u2019un besoin personnel : m\u2019aider à organiser et à mieux contrôler mes finances. En chemin, j\u2019ai compris que ce contrôle pouvait être utile à d\u2019autres — je la partage donc avec toutes les personnes intéressées par un meilleur contrôle de leurs finances personnelles.',
  'informacao.objetivo2':
    'L\u2019un de ces objectifs est le <strong>FIRE</strong> (<em>Financial Independence, Retire Early</em>) : un mouvement culturel très populaire dont le but est d\u2019accumuler agressivement du patrimoine pour atteindre l\u2019indépendance financière et la retraite anticipée.',
  'informacao.privacidade': 'Confidentialité',
  'informacao.privacidade1':
    '<strong>Cette application n\u2019utilise ni cookies ni collecte de données personnelles.</strong>',
  'informacao.privacidade2':
    'Pas de comptes, de suivi ni de publicité : toutes tes informations restent <strong>sur ton appareil</strong>, protégées par un chiffrement <code>AES-GCM</code>. Si tu jumelles des appareils, la synchronisation passe par une base centrale chiffrée au repos. Tu peux tout supprimer à tout moment via la page Sauvegarde.',
  'informacao.termos': 'Conditions d\u2019utilisation',
  'informacao.termos1':
    '<strong>Personal Management</strong> est fournie « telle quelle », sans garantie. C\u2019est un outil d\u2019aide à la gestion de tes finances personnelles — ce n\u2019est pas un service de conseil financier.',
  'informacao.termos2':
    'Tu es responsable de conserver ta clé principale et de garder l\u2019accès à tes données. Comme l\u2019information reste uniquement sur ton appareil, nous recommandons de faire des sauvegardes régulières via la page Sauvegarde.',
  'informacao.rodape': '© 2026 Derson Ussuale · Personal Management v0.1.0',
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
  'comum.pin': 'PIN',
  'comum.pinAtual': 'Aktuelle PIN',
  'comum.novoPin': 'Neue PIN',

  'entrar.titulo': 'Anmelden',
  'entrar.cabecalho': 'Entsperren',
  'entrar.subtituloEntrar': 'Gib deine PIN ein, um auf deine Daten zuzugreifen.',
  'entrar.subtituloRecuperar': 'Gib den Hauptschlüssel ein, den du beim Festlegen der PIN gespeichert hast.',
  'entrar.subtituloNovoPin': 'Lege eine neue PIN fest, um wieder Zugriff zu erhalten.',
  'entrar.entrar': 'Anmelden',
  'entrar.verificar': 'Wird geprüft…',
  'entrar.esqueciPin': 'Ich habe meine PIN vergessen',
  'entrar.chaveMestre': 'Hauptschlüssel',
  'entrar.placeholderChave': 'z. B. a1b2c3d4e5f6…',
  'entrar.recuperar': 'Wiederherstellen',
  'entrar.aRecuperar': 'Wird wiederhergestellt…',
  'entrar.definirNovoPin': 'Neue PIN festlegen',
  'entrar.aDefinir': 'Wird festgelegt…',
  'entrar.erroPinSeis': 'Die PIN muss genau 6 Ziffern haben.',
  'entrar.erroPinsNaoCoincidem': 'Die PINs stimmen nicht überein.',

  'seguranca.titulo': 'Sicherheit',
  'seguranca.descricao':
    'Die PIN schützt die lokale Datenbank mit <code>AES-GCM</code>-Verschlüsselung (Schlüssel abgeleitet über <code>PBKDF2</code>; die PIN wird nie gespeichert).',
  'seguranca.descricaoDesbloqueio': 'Das Entsperren wird zu Beginn jeder Browser-Sitzung angefordert.',
  'seguranca.guardaChave': 'Speichere deinen Hauptschlüssel',
  'seguranca.descricaoChave':
    'Wenn du die PIN vergisst, brauchst du diesen Schlüssel, um den Zugriff auf deine Daten wiederherzustellen. Bewahre ihn sicher auf — gib ihn nicht weiter.',
  'seguranca.copiar': 'Kopieren',
  'seguranca.jaGuardei': 'Ich habe ihn gespeichert',
  'seguranca.alterarPin': 'PIN ändern',
  'seguranca.definirPin': 'PIN festlegen',
  'seguranca.badgeDefinido': 'festgelegt',
  'seguranca.badgeSemPin': 'ohne PIN',
  'seguranca.bloquearAgora': 'Jetzt sperren',
  'seguranca.removerPin': 'PIN entfernen',
  'seguranca.comoFunciona': 'So funktioniert es',
  'seguranca.comoFunciona1':
    'Ohne festgelegte PIN wird die Datenbank unverschlüsselt gespeichert und die App öffnet direkt die Übersicht.',
  'seguranca.comoFunciona2':
    'Mit PIN wird die Datenbank auf dem Gerät verschlüsselt und die Middleware leitet zu <code>/entrar</code> weiter, bis du in der aktuellen Browser-Sitzung entsperrst.',
  'seguranca.comoFunciona3':
    'Die PIN wird nie gespeichert: Zum Entsperren wird der Schlüssel abgeleitet und die Entschlüsselung versucht. Bei falscher PIN schlägt die Entschlüsselung fehl.',
  'seguranca.sucessoChaveCopiada': 'Hauptschlüssel kopiert.',
  'seguranca.erroCopiar': 'Kopieren nicht möglich. Kopiere ihn manuell.',
  'seguranca.sucessoPinAlterado': 'PIN geändert.',
  'seguranca.sucessoPinDefinido': 'PIN festgelegt.',
  'seguranca.sucessoPinRemovido': 'PIN entfernt.',
  'seguranca.confirmarRemover': 'PIN entfernen? Die App fragt dann nicht mehr nach dem Entsperren.',

  'backup.titulo': 'Backup',
  'backup.descricao': 'Lade eine Kopie der Datenbank herunter oder stelle eine frühere Kopie wieder her.',
  'backup.fazerBackup': 'Backup erstellen',
  'backup.descricaoFazer':
    'Lädt eine <code>.db</code>-Datei mit allen Daten herunter: Pläne, Konten, Ausgaben, Einnahmen, Herausforderungen, Positionen und Bewegungen.',
  'backup.descarregarBackup': 'Backup herunterladen',
  'backup.aDescarregar': 'Wird heruntergeladen…',
  'backup.relatorioPdf': 'Bankkontostände-Bericht (PDF)',
  'backup.backupAutomatico': 'Automatisches Backup',
  'backup.descricaoAutomatico':
    'Die App erstellt automatisch im Hintergrund einen Schnappschuss. Hier siehst du den letzten Backup-Eintrag.',
  'backup.semBackups': 'Noch keine automatischen Backups aufgezeichnet.',
  'backup.ultimoBackup': 'Letztes automatisches Backup',
  'backup.restaurarBackup': 'Backup wiederherstellen',
  'backup.descricaoRestaurar':
    'Ersetzt die aktuelle Datenbank durch den Inhalt einer Backup-<code>.db</code>-Datei. Dieser Vorgang ist für die aktuellen Daten <strong>unumkehrbar</strong>.',
  'backup.ficheiro': 'Backup-Datei',
  'backup.aRestaurar': 'Wird wiederhergestellt…',
  'backup.apagarBase': 'Datenbank löschen',
  'backup.descricaoApagar':
    'Löscht alle Daten und erstellt eine neue, leere Datenbank (unter Anwendung des Basisschemas). Dieser Vorgang ist <strong>unumkehrbar</strong>.',
  'backup.aApagar': 'Wird gelöscht…',
  'backup.apagarCriar': 'Löschen und neue Datenbank erstellen',
  'backup.apagarManterContas': 'Löschen, aber Bankkontodaten behalten…',
  'backup.descricaoManter':
    'Behält <strong>Name, IBAN und Typ</strong> der Konten. Wähle, was mit dem Saldo und dem Kontoauszug geschehen soll:',
  'backup.manterSaldo': 'Saldo und Kontoauszug behalten',
  'backup.zerarContas': 'Konten auf null setzen (nur Name/IBAN)',
  'backup.sucessoDescarregado': 'Backup heruntergeladen.',
  'backup.erroEscolher': 'Wähle zuerst die Backup-Datei aus.',
  'backup.confirmarRestaurar':
    'Dieses Backup wiederherstellen? Die aktuellen Daten werden durch die Dateidaten ersetzt.',
  'backup.sucessoRestaurado': 'Backup wiederhergestellt ({contas} Konto/Konten). Wird neu geladen…',
  'backup.confirmarApagar':
    'ALLE Daten löschen und eine neue, leere Datenbank erstellen? Dieser Vorgang ist unumkehrbar.',
  'backup.sucessoApagado': 'Datenbank gelöscht und neu erstellt. Wird neu geladen…',
  'backup.confirmarZerar':
    'Alles löschen und die Bankkonten auf NULL setzen (nur Name/IBAN behalten)? Dieser Vorgang ist unumkehrbar.',
  'backup.confirmarManter':
    'Alles löschen und die Bankkonten mit Saldo und Kontoauszug behalten? Dieser Vorgang ist unumkehrbar.',
  'backup.sucessoManter': 'Daten gelöscht, Bankkonten behalten. Wird neu geladen…',

  'informacao.titulo': 'Informationen',
  'informacao.subtitulo': 'Über diese Anwendung, ihren Autor und ihren Zweck.',
  'informacao.oQueE': 'Was es ist',
  'informacao.oQueETexto':
    '<strong>Personal Management</strong> ist eine <strong>Offline-first</strong>-Finanz-App: deine Daten — Konten, Pläne, Ausgaben, Einnahmen und Herausforderungen — werden <strong>auf deinem Gerät</strong> gespeichert, nie auf einem Server. Alles ist durch <code>AES-GCM</code>-Verschlüsselung geschützt, und du kannst den Zugriff mit einer PIN sperren.',
  'informacao.autor': 'Autor',
  'informacao.autorTexto': 'Diese Anwendung wurde von <strong>Derson Ussuale</strong> erstellt.',
  'informacao.contactos': 'Kontakte',
  'informacao.email': 'E-Mail',
  'informacao.objetivo': 'Zweck',
  'informacao.objetivo1':
    'Sie entstand aus einem persönlichen Bedürfnis: mir selbst zu helfen, meine Finanzen zu organisieren und besser zu kontrollieren. Unterwegs wurde mir klar, dass diese Kontrolle auch für andere nützlich sein kann — daher teile ich sie mit allen, die mehr Kontrolle über ihre persönlichen Finanzen haben möchten.',
  'informacao.objetivo2':
    'Eines dieser Ziele ist <strong>FIRE</strong> (<em>Financial Independence, Retire Early</em>): eine sehr beliebte kulturelle Bewegung, deren Ziel es ist, aggressiv Vermögen aufzubauen, um finanzielle Unabhängigkeit und den vorzeitigen Ruhestand zu erreichen.',
  'informacao.privacidade': 'Datenschutz',
  'informacao.privacidade1':
    '<strong>Diese Anwendung verwendet keine Cookies und erhebt keine personenbezogenen Daten.</strong>',
  'informacao.privacidade2':
    'Keine Konten, kein Tracking, keine Werbung: Alle deine Informationen bleiben <strong>auf deinem Gerät</strong>, geschützt durch <code>AES-GCM</code>-Verschlüsselung. Wenn du Geräte koppelst, läuft die Synchronisierung über eine zentrale, ruhend verschlüsselte Datenbank. Du kannst jederzeit über die Backup-Seite alles löschen.',
  'informacao.termos': 'Nutzungsbedingungen',
  'informacao.termos1':
    '<strong>Personal Management</strong> wird „wie besehen\u201C ohne Gewährleistung bereitgestellt. Es ist ein Hilfsmittel zur Verwaltung deiner persönlichen Finanzen — kein Finanzberatungsdienst.',
  'informacao.termos2':
    'Du bist dafür verantwortlich, deinen Hauptschlüssel aufzubewahren und den Zugriff auf deine Daten zu erhalten. Da die Informationen nur auf deinem Gerät bleiben, empfehlen wir regelmäßige Backups über die Backup-Seite.',
  'informacao.rodape': '© 2026 Derson Ussuale · Personal Management v0.1.0',
}

export const mensagens: Record<Lingua, Record<ChaveMensagem, string>> = { pt, en, fr, de }
