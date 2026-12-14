import type { Translation } from '@ismou-workspace/translations';
import type { PassMessages } from './en';

export const fr: Translation<PassMessages> = {
  layout: {
    appName: 'Pass',
    navigation: 'Pass',
    backToItems: 'Retour à vos éléments',
    newItem: 'Nouvel élément',
    newItemOf: { login: 'Identifiant', card: 'Carte', identity: 'Identité', note: 'Note' },
    lock: 'Verrouiller',
    lockShortcut: 'Verrouiller Pass',
  },
  views: {
    all: 'Tous les éléments',
    favorites: 'Favoris',
    trash: 'Corbeille',
    health: 'Santé des mots de passe',
    generator: 'Générateur',
    settings: 'Paramètres',
    vaults: 'Coffres',
    types: 'Types',
  },
  setup: {
    slogan: 'Un mot de passe pour tous les autres.',
    heading: 'Configurer Pass',
    intro:
      "Pass chiffre tout sur vos appareils avec un mot de passe principal que vous seul connaissez : ni le serveur ni ceux qui l'administrent ne peuvent lire votre coffre.",
    password: 'Mot de passe principal',
    passwordHint:
      'Au moins 10 caractères. Quelques mots au hasard se retiennent facilement et se devinent difficilement.',
    confirm: 'Mot de passe principal, à nouveau',
    tooShort: 'Au moins 10 caractères.',
    tooWeak: 'Trop facile à deviner : ajoutez un mot ou deux.',
    mismatch: 'Les deux mots de passe diffèrent.',
    create: 'Créer mon coffre',
    creating: 'Création de votre coffre',
    failed: "Le coffre n'a pas pu être créé",
    firstVault: 'Personnel',
    noRecovery:
      'Personne ne peut réinitialiser un mot de passe principal oublié : seule votre clé de récupération le peut. Gardez-la en lieu sûr.',
  },
  recoveryKit: {
    heading: 'Votre clé de récupération',
    description:
      'Avec elle, vous pourrez choisir un nouveau mot de passe principal si vous oubliez le vôtre. Sans les deux, votre coffre est perdu pour de bon. Gardez-la hors de Pass : imprimée, ou en lieu sûr.',
    download: 'Télécharger',
    print: 'Imprimer',
    saved: "J'ai gardé ma clé de récupération en lieu sûr",
    continue: 'Ouvrir mon coffre',
    fileName: 'pass-cle-de-recuperation.txt',
    fileText: (key: string, account: string, date: string) =>
      `Clé de récupération de Pass\n\nCompte : ${account}\nCréée le : ${date}\n\n${key}\n\nAvec cette clé, vous pouvez choisir un nouveau mot de passe principal dans Pass (Déverrouiller › Oublié ?).\nGardez-la secrète, hors de Pass.\n`,
  },
  unlock: {
    slogan: 'Votre coffre est verrouillé.',
    heading: 'Déverrouiller Pass',
    signedInAs: (email: string) => `Connecté en tant que ${email}`,
  },
  recover: {
    heading: 'Utiliser votre clé de récupération',
    description:
      'Saisissez votre clé de récupération, puis choisissez un nouveau mot de passe principal.',
    key: 'Clé de récupération',
    wrongKey: "Ce n'est pas la clé de récupération de ce coffre.",
    newPassword: 'Nouveau mot de passe principal',
    confirm: 'Nouveau mot de passe principal, à nouveau',
    submit: 'Choisir ce mot de passe principal',
    failed: "Le mot de passe principal n'a pas pu être changé",
    back: 'Revenir au déverrouillage',
    newKitAdvice:
      "C'est fait. Créez une nouvelle clé de récupération dans les paramètres si l'ancienne a pu être vue.",
  },
  items: {
    empty: {
      all: 'Rien pour le moment',
      allDescription:
        "Ajoutez votre premier identifiant, ou importez vos mots de passe d'un autre gestionnaire dans les paramètres.",
      favorites: 'Aucun favori',
      favoritesDescription:
        'Mettez en favori les éléments que vous utilisez le plus : ils apparaissent ici et sur l’accueil.',
      trash: 'La corbeille est vide',
      trashDescription: 'Les éléments mis à la corbeille y restent 30 jours, puis disparaissent.',
      search: 'Aucun résultat',
      searchDescription: "Essayez d'autres mots.",
      type: 'Aucun pour le moment',
      vault: 'Ce coffre est vide',
    },
    searchPlaceholder: 'Chercher dans la liste',
    count: (count: number) => (count <= 1 ? `${count} élément` : `${count} éléments`),
    unreadable: (count: number) =>
      count === 1
        ? "1 élément n'a pas pu être déchiffré : il a été modifié hors de Pass, ou par une version plus récente."
        : `${count} éléments n'ont pas pu être déchiffrés : ils ont été modifiés hors de Pass, ou par une version plus récente.`,
    loadFailed: "Vos éléments n'ont pas pu être chargés",
    close: 'Fermer',
    actions: {
      edit: 'Modifier',
      favorite: 'Ajouter aux favoris',
      unfavorite: 'Retirer des favoris',
      moveTo: 'Déplacer vers',
      trash: 'Mettre à la corbeille',
      restore: 'Restaurer',
      deleteForever: 'Supprimer définitivement',
      copyPassword: 'Copier le mot de passe',
    },
    actionsFor: (title: string) => `Actions pour ${title}`,
    newTitle: (type: string) => `${type} (nouveau)`,
    emptyTrash: 'Vider la corbeille',
    emptyTrashTitle: 'Vider la corbeille ?',
    emptyTrashDescription: (count: number) =>
      count === 1
        ? "L'élément de la corbeille sera supprimé définitivement."
        : `Les ${count} éléments de la corbeille seront supprimés définitivement.`,
    deleteTitle: 'Le supprimer définitivement ?',
    deleteDescription: (title: string) => `« ${title} » sera supprimé définitivement.`,
    failed: "Cela n'a pas pu être fait",
    trashedOn: (date: string) => `Dans la corbeille depuis le ${date}`,
  },
  vaults: {
    new: 'Nouveau coffre',
    rename: 'Renommer',
    delete: 'Supprimer',
    actionsFor: (name: string) => `Actions pour ${name}`,
    createTitle: 'Nouveau coffre',
    createDescription: 'Un coffre rassemble des éléments : travail, famille, comptes partagés.',
    editTitle: 'Renommer le coffre',
    editDescription:
      'Son nom et sa couleur, sur vos appareils seulement : chiffrés comme le reste.',
    name: 'Nom',
    color: 'Couleur',
    nameRequired: 'Donnez-lui un nom.',
    create: 'Créer',
    failed: "Le coffre n'a pas pu être enregistré",
    deleteTitle: 'Supprimer ce coffre ?',
    deleteDescription: (name: string, count: number) =>
      count === 0
        ? `« ${name} » est vide : il disparaît simplement.`
        : `« ${name} » disparaît, et ${count === 1 ? 'son élément va' : `ses ${count} éléments vont`} à la corbeille, d'où vous pourrez ${count === 1 ? 'le' : 'les'} restaurer pendant 30 jours.`,
    lastVault: 'Votre dernier coffre reste : les éléments en ont besoin.',
    deleteFailed: "Le coffre n'a pas pu être supprimé",
  },
  colors: {
    blue: 'Bleu',
    cyan: 'Cyan',
    green: 'Vert',
    violet: 'Violet',
    pink: 'Rose',
    yellow: 'Jaune',
    orange: 'Orange',
    red: 'Rouge',
  },
  search: {
    placeholder: 'Chercher dans Pass',
    favorites: 'Favoris',
    recent: 'Modifiés récemment',
  },
  health: {
    description:
      'Ce qu’il faut changer en premier : les mots de passe faciles à deviner, utilisés sur plusieurs sites, ou trouvés dans des fuites de données connues.',
    weak: 'Faibles',
    weakDescription: 'Faciles à deviner : remplacez-les par des mots de passe générés.',
    reused: 'Réutilisés',
    reusedDescription: 'Le même mot de passe sur plusieurs sites : une seule fuite les ouvre tous.',
    breached: 'Divulgués',
    breachedDescription:
      'Trouvés dans des fuites de données connues (Have I Been Pwned). Seuls les 5 premiers caractères du hachage SHA-1 de chaque mot de passe quittent votre appareil.',
    check: 'Rechercher dans les fuites',
    checking: 'Recherche en cours',
    checkFailed: "Have I Been Pwned n'a pas pu être joint",
    noneWeak: 'Aucun mot de passe faible.',
    noneReused: "Aucun mot de passe n'est utilisé deux fois.",
    noneBreached: "Aucun de vos mots de passe n'a été trouvé dans une fuite.",
    notChecked: 'Pas encore vérifié.',
    reusedTimes: (count: number) => `Utilisé pour ${count} éléments`,
    seenTimes: (count: number) =>
      count === 1
        ? 'Vu une fois dans des fuites'
        : `Vu ${count.toLocaleString('fr')} fois dans des fuites`,
    measuring: 'Évaluation de vos mots de passe',
    allGood: 'Tout va bien.',
  },
  generator: {
    description:
      "Créez un mot de passe robuste, ou une phrase de passe facile à saisir. Ce que vous copiez ici est gardé ci-dessous un moment : rien n'est jamais perdu.",
    history: 'Générés récemment',
    historyDescription:
      "Les derniers mots de passe copiés ou remplis, au cas où l'un n'aurait pas été enregistré.",
    noHistory: 'Rien pour le moment.',
    clearHistory: 'Effacer',
    usedOn: (site: string, date: string) => (site ? `${site} · ${date}` : date),
  },
  settings: {
    description: 'Comment Pass se déverrouille, remplit et garde votre coffre.',
    unlock: {
      title: 'Déverrouillage',
      description: 'Comment Pass s’ouvre sur ce navigateur, et quand il se verrouille seul.',
      pin: 'Déverrouiller avec un code PIN',
      pinDescription:
        'Sur ce navigateur, un code PIN court au lieu de votre mot de passe principal. Après 5 codes erronés, le mot de passe principal redevient nécessaire.',
      pinOn: 'Ce navigateur se déverrouille avec un code PIN.',
      setPin: 'Choisir un code PIN',
      changePin: 'Changer le code PIN',
      removePin: 'Retirer le code PIN',
      pinTitle: 'Déverrouiller avec un code PIN',
      pinField: 'Code PIN (6 chiffres)',
      pinConfirm: 'Code PIN, à nouveau',
      pinInvalid: 'Six chiffres.',
      pinMismatch: 'Les deux codes PIN diffèrent.',
      passwordField: 'Mot de passe principal',
      pinFailed: "Le code PIN n'a pas pu être enregistré",
      forgetPins: 'Oublier le code PIN de chaque appareil',
      forgetPinsDescription:
        'Chaque navigateur et appareil se déverrouille de nouveau avec le mot de passe principal.',
      autoLock: 'Verrouiller après',
      autoLockDescription:
        'Se verrouille quand ce navigateur est resté inactif aussi longtemps. Un rechargement verrouille toujours.',
      minutes: (count: number) =>
        count < 60 ? `${count} minutes` : count === 60 ? '1 heure' : `${count / 60} heures`,
    },
    password: {
      title: 'Mot de passe principal',
      description: 'Votre coffre est chiffré avec lui : Pass ne le connaît jamais.',
      change: 'Changer le mot de passe principal',
      changeTitle: 'Changer le mot de passe principal',
      current: 'Mot de passe principal actuel',
      next: 'Nouveau mot de passe principal',
      confirm: 'Nouveau mot de passe principal, à nouveau',
      changed: 'Votre mot de passe principal a changé.',
      failed: "Le mot de passe principal n'a pas pu être changé",
      newKit: 'Créer une nouvelle clé de récupération',
      newKitTitle: 'Créer une nouvelle clé de récupération',
      newKitDescription: "L'ancienne clé de récupération cesse aussitôt de fonctionner.",
    },
    autofill: {
      title: 'Remplissage',
      description: "Ce que l'extension du navigateur remplit pour vous.",
      signUpEmail: 'E-mail pour les inscriptions',
      signUpEmailHint: (email: string) =>
        `Proposé quand vous créez un compte sur un site. Vide : ${email}.`,
      neverSave: "Jamais proposé d'enregistrer sur",
      neverSaveEmpty: "Pass propose d'enregistrer les identifiants partout.",
      removeSite: (site: string) => `Proposer de nouveau d'enregistrer sur ${site}`,
      siteIcons: 'Afficher les icônes des sites',
      siteIconsHint:
        'Le serveur de Pass les récupère, si bien que les sites ne vous voient pas : il connaît alors le nom des sites de vos identifiants, rien d’autre.',
      saved: 'Enregistré',
      failed: "Les paramètres n'ont pas pu être enregistrés",
    },
    extension: {
      title: 'Extension du navigateur',
      description:
        'Pass pour Chrome et Firefox remplit vos identifiants, codes et clés d’accès, et propose d’enregistrer les nouveaux. Elle se connecte avec votre compte Ismou, puis se déverrouille avec votre mot de passe principal ou votre code PIN.',
      firefox: 'Installer pour Firefox',
      chrome: 'Installer pour Chrome',
    },
    transfer: {
      title: 'Importer et exporter',
      description:
        "Apportez vos mots de passe d'un autre gestionnaire, ou gardez une copie des vôtres.",
      import: 'Importer',
      export: 'Exporter',
    },
    danger: {
      title: 'Recommencer',
      description:
        'Supprime tout votre coffre, sur chaque appareil : éléments, coffres, paramètres, codes PIN.',
      delete: 'Supprimer mon coffre',
      deleteTitle: 'Supprimer tout votre coffre ?',
      deleteDescription:
        "Tout ce qui est dans Pass disparaît définitivement, sur chaque appareil. Exportez-le d'abord si vous pourriez en avoir besoin.",
      confirm: 'Saisissez votre mot de passe principal pour confirmer',
      failed: "Le coffre n'a pas pu être supprimé",
    },
  },
  transfer: {
    importTitle: 'Importer',
    importDescription:
      'Depuis Bitwarden (.json, .csv), Proton Pass (.zip, .csv), 1Password, Chrome, Edge, Brave, Firefox, ou tout tableur de mots de passe (.csv). Pass lit le fichier ici, dans votre navigateur.',
    what: 'Quoi importer',
    allKinds: 'Tout',
    chooseFile: 'Choisir un fichier',
    into: 'Dans le coffre',
    found: (count: number, format: string) =>
      count === 1 ? `1 élément trouvé (${format}).` : `${count} éléments trouvés (${format}).`,
    existing: (count: number) =>
      count === 1 ? 'Dont 1 déjà dans Pass.' : `Dont ${count} déjà dans Pass.`,
    passkeysAdded: (count: number) =>
      count === 1
        ? "1 clé d'accès va à un identifiant que Pass a déjà."
        : `${count} clés d'accès vont à des identifiants que Pass a déjà.`,
    addPasskeys: (count: number) =>
      count === 1 ? "Ajouter 1 clé d'accès" : `Ajouter ${count} clés d'accès`,
    nothingFound: "Rien d'importable n'a été trouvé dans ce fichier.",
    unreadable: 'Ce fichier ne peut pas être lu : exportez-le de nouveau, non chiffré.',
    importing: (done: number, total: number) => `Import de ${done} sur ${total}`,
    import: (count: number) => (count === 1 ? 'Importer 1 élément' : `Importer ${count} éléments`),
    imported: (count: number) =>
      count === 1 ? '1 élément importé.' : `${count} éléments importés.`,
    failed: "L'import a échoué",
    exportTitle: 'Exporter',
    exportDescription:
      'Une copie de tout votre coffre, en clair : quiconque a le fichier lit chaque mot de passe. Gardez-le en sécurité, supprimez-le une fois utilisé.',
    format: 'Format',
    json: 'Pass (.json) : tout, pour le réimporter',
    csv: 'Tableur (.csv) : les identifiants, pour d’autres gestionnaires',
    password: 'Mot de passe principal',
    exportButton: "Télécharger l'export",
    exportFailed: "L'export a échoué",
    wrongPassword: "Ce n'est pas votre mot de passe principal.",
  },
  formats: {
    bitwardenJson: 'Bitwarden',
    bitwardenCsv: 'Bitwarden',
    protonJson: 'Proton Pass',
    protonCsv: 'Proton Pass',
    passJson: 'Pass',
    chromeCsv: 'Chrome, Edge ou Brave',
    firefoxCsv: 'Firefox',
    onePasswordCsv: '1Password',
    genericCsv: 'un tableur',
  },
};
