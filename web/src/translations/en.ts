/** Every text of the Pass web client, in English: the source of the other languages. */
export const en = {
  layout: {
    appName: 'Pass',
    navigation: 'Pass',
    backToItems: 'Back to your items',
    newItem: 'New item',
    newItemOf: { login: 'Login', card: 'Card', identity: 'Identity', note: 'Note' },
    lock: 'Lock',
    lockShortcut: 'Lock Pass',
  },
  views: {
    all: 'All items',
    favorites: 'Favorites',
    trash: 'Trash',
    health: 'Password health',
    generator: 'Generator',
    settings: 'Settings',
    vaults: 'Vaults',
    types: 'Types',
  },
  setup: {
    slogan: 'One password for all the others.',
    heading: 'Set up Pass',
    intro:
      'Pass encrypts everything on your devices with a master password only you know: neither the server nor anyone running it can read your vault.',
    password: 'Master password',
    passwordHint:
      'At least 10 characters. A few random words are easy to remember and hard to guess.',
    confirm: 'Master password again',
    tooShort: 'At least 10 characters.',
    tooWeak: 'Too easy to guess: add a word or two.',
    mismatch: 'The two passwords differ.',
    create: 'Create my vault',
    creating: 'Creating your vault',
    failed: 'The vault could not be created',
    firstVault: 'Personal',
    noRecovery:
      'Nobody can reset a forgotten master password: only your recovery key can. Keep it somewhere safe.',
  },
  recoveryKit: {
    heading: 'Your recovery key',
    description:
      'With it, you can set a new master password if you forget yours. Without both, your vault is lost for good. Save it outside Pass: printed, or in a safe place.',
    download: 'Download',
    print: 'Print',
    saved: 'I saved my recovery key somewhere safe',
    continue: 'Open my vault',
    fileName: 'pass-recovery-key.txt',
    fileText: (key: string, account: string, date: string) =>
      `Pass recovery key\n\nAccount: ${account}\nMade: ${date}\n\n${key}\n\nWith this key, you can set a new master password in Pass (Unlock › Forgot it?).\nKeep it secret, outside Pass.\n`,
  },
  unlock: {
    slogan: 'Your vault is locked.',
    heading: 'Unlock Pass',
    signedInAs: (email: string) => `Signed in as ${email}`,
  },
  recover: {
    heading: 'Use your recovery key',
    description: 'Type your recovery key, then choose a new master password.',
    key: 'Recovery key',
    wrongKey: 'This is not the recovery key of this vault.',
    newPassword: 'New master password',
    confirm: 'New master password again',
    submit: 'Set the new master password',
    failed: 'The master password could not be changed',
    back: 'Back to unlocking',
    newKitAdvice:
      'Done. Make a new recovery key in Settings if you think the old one was seen by someone else.',
  },
  items: {
    empty: {
      all: 'Nothing here yet',
      allDescription:
        'Add your first login, or import your passwords from another manager in Settings.',
      favorites: 'No favorites',
      favoritesDescription: 'Star the items you use most: they show here and on the home page.',
      trash: 'The trash is empty',
      trashDescription: 'Items put in the trash stay here 30 days, then go for good.',
      search: 'Nothing matches',
      searchDescription: 'Try other words.',
      type: 'None yet',
      vault: 'This vault is empty',
    },
    searchPlaceholder: 'Search the list',
    count: (count: number) => (count === 1 ? '1 item' : `${count} items`),
    unreadable: (count: number) =>
      count === 1
        ? '1 item could not be decrypted: it was changed outside Pass, or by a newer version.'
        : `${count} items could not be decrypted: they were changed outside Pass, or by a newer version.`,
    loadFailed: 'Your items could not be loaded',
    close: 'Close',
    actions: {
      edit: 'Edit',
      favorite: 'Add to favorites',
      unfavorite: 'Remove from favorites',
      moveTo: 'Move to',
      trash: 'Move to the trash',
      restore: 'Restore',
      deleteForever: 'Delete forever',
      copyPassword: 'Copy the password',
    },
    actionsFor: (title: string) => `Actions for ${title}`,
    newTitle: (type: string) => `New ${type.toLowerCase()}`,
    emptyTrash: 'Empty the trash',
    emptyTrashTitle: 'Empty the trash?',
    emptyTrashDescription: (count: number) =>
      count === 1
        ? 'The item in the trash will be deleted for good.'
        : `The ${count} items in the trash will be deleted for good.`,
    deleteTitle: 'Delete it forever?',
    deleteDescription: (title: string) => `“${title}” will be deleted for good.`,
    failed: 'This could not be done',
    trashedOn: (date: string) => `In the trash since ${date}`,
  },
  vaults: {
    new: 'New vault',
    rename: 'Rename',
    delete: 'Delete',
    actionsFor: (name: string) => `Actions for ${name}`,
    createTitle: 'New vault',
    createDescription: 'A vault keeps items together: work, family, shared accounts.',
    editTitle: 'Rename the vault',
    editDescription: 'Its name and colour, on your devices only: encrypted like the rest.',
    name: 'Name',
    color: 'Colour',
    nameRequired: 'Give it a name.',
    create: 'Create',
    failed: 'The vault could not be saved',
    deleteTitle: 'Delete this vault?',
    deleteDescription: (name: string, count: number) =>
      count === 0
        ? `“${name}” is empty: it simply goes.`
        : `“${name}” goes, and its ${count === 1 ? 'item goes' : `${count} items go`} to the trash, where you can restore ${count === 1 ? 'it' : 'them'} for 30 days.`,
    lastVault: 'Your last vault stays: items need one.',
    deleteFailed: 'The vault could not be deleted',
  },
  colors: {
    blue: 'Blue',
    cyan: 'Cyan',
    green: 'Green',
    violet: 'Violet',
    pink: 'Pink',
    yellow: 'Yellow',
    orange: 'Orange',
    red: 'Red',
  },
  search: {
    placeholder: 'Search in Pass',
    favorites: 'Favorites',
    recent: 'Changed lately',
  },
  health: {
    description:
      'What to change first: passwords easy to guess, used for several sites, or found in known data breaches.',
    weak: 'Weak',
    weakDescription: 'Easy to guess: replace them with generated ones.',
    reused: 'Reused',
    reusedDescription: 'The same password for several sites: one breach opens them all.',
    breached: 'Breached',
    breachedDescription:
      'Found in known data breaches (Have I Been Pwned). Only the first 5 characters of each password’s SHA-1 hash leave your device.',
    check: 'Check for breaches',
    checking: 'Checking',
    checkFailed: 'Have I Been Pwned could not be reached',
    noneWeak: 'No weak password.',
    noneReused: 'No password is used twice.',
    noneBreached: 'None of your passwords was found in a breach.',
    notChecked: 'Not checked yet.',
    reusedTimes: (count: number) => `Used for ${count} items`,
    seenTimes: (count: number) =>
      count === 1 ? 'Seen once in breaches' : `Seen ${count.toLocaleString()} times in breaches`,
    measuring: 'Measuring your passwords',
    allGood: 'Everything looks good.',
  },
  generator: {
    description:
      'Make a strong password, or a passphrase easy to type. What you copy here is kept below for a while, so it is never lost.',
    history: 'Generated lately',
    historyDescription: 'The last passwords you copied or filled in, in case one was not saved.',
    noHistory: 'Nothing yet.',
    clearHistory: 'Clear',
    usedOn: (site: string, date: string) => (site ? `${site} · ${date}` : date),
  },
  settings: {
    description: 'How Pass unlocks, fills and keeps your vault.',
    unlock: {
      title: 'Unlocking',
      description: 'How Pass opens on this browser, and when it locks itself.',
      pin: 'Unlock with a PIN',
      pinDescription:
        'On this browser, a short PIN instead of your master password. After 5 wrong PINs, the master password is needed again.',
      pinOn: 'This browser unlocks with a PIN.',
      setPin: 'Set a PIN',
      changePin: 'Change the PIN',
      removePin: 'Remove the PIN',
      pinTitle: 'Unlock with a PIN',
      pinField: 'PIN (6 digits)',
      pinConfirm: 'PIN again',
      pinInvalid: 'Six digits.',
      pinMismatch: 'The two PINs differ.',
      passwordField: 'Master password',
      pinFailed: 'The PIN could not be set',
      forgetPins: 'Forget every device’s PIN',
      forgetPinsDescription: 'Every browser and device unlocks with the master password again.',
      autoLock: 'Lock after',
      autoLockDescription:
        'Locks once this browser was left alone that long. A reload always locks.',
      minutes: (count: number) =>
        count < 60 ? `${count} minutes` : count === 60 ? '1 hour' : `${count / 60} hours`,
    },
    password: {
      title: 'Master password',
      description: 'Your vault is encrypted with it: Pass never knows it.',
      change: 'Change the master password',
      changeTitle: 'Change the master password',
      current: 'Current master password',
      next: 'New master password',
      confirm: 'New master password again',
      changed: 'Your master password changed.',
      failed: 'The master password could not be changed',
      newKit: 'Make a new recovery key',
      newKitTitle: 'Make a new recovery key',
      newKitDescription: 'The old recovery key stops working at once.',
    },
    autofill: {
      title: 'Filling in',
      description: 'What the browser extension fills in for you.',
      signUpEmail: 'Email for sign-ups',
      signUpEmailHint: (email: string) =>
        `Offered when you create an account on a site. Empty: ${email}.`,
      neverSave: 'Never offered to save on',
      neverSaveEmpty: 'Pass offers to save logins everywhere.',
      removeSite: (site: string) => `Offer to save on ${site} again`,
      siteIcons: "Show sites' icons",
      siteIconsHint:
        "Pass' server fetches them, so sites never see you: it then knows the names of your logins' sites, nothing else of them.",
      saved: 'Saved',
      failed: 'The settings could not be saved',
    },
    extension: {
      title: 'Browser extension',
      description:
        'Pass for Chrome and Firefox fills in your logins, codes and passkeys, and offers to save the new ones. It signs in with your Ismou account, then unlocks with your master password or PIN.',
      firefox: 'Install for Firefox',
      chrome: 'Install for Chrome',
    },
    transfer: {
      title: 'Import and export',
      description: 'Bring your passwords from another manager, or take a copy of yours.',
      import: 'Import',
      export: 'Export',
    },
    danger: {
      title: 'Start over',
      description: 'Deletes your whole vault, on every device: items, vaults, settings, PINs.',
      delete: 'Delete my vault',
      deleteTitle: 'Delete your whole vault?',
      deleteDescription:
        'Everything in Pass goes for good, on every device. Export it first if you may need it.',
      confirm: 'Type your master password to confirm',
      failed: 'The vault could not be deleted',
    },
  },
  transfer: {
    importTitle: 'Import',
    importDescription:
      'From Bitwarden (.json, .csv), Proton Pass (.zip, .csv), 1Password, Chrome, Edge, Brave, Firefox, or any spreadsheet of passwords (.csv). Pass reads the file here, in your browser.',
    what: 'What to import',
    allKinds: 'Everything',
    chooseFile: 'Choose a file',
    into: 'Into the vault',
    found: (count: number, format: string) =>
      count === 1 ? `1 item found (${format}).` : `${count} items found (${format}).`,
    existing: (count: number) =>
      count === 1 ? '1 of them is already in Pass.' : `${count} of them are already in Pass.`,
    passkeysAdded: (count: number) =>
      count === 1
        ? '1 passkey goes to a login Pass already has.'
        : `${count} passkeys go to logins Pass already has.`,
    addPasskeys: (count: number) => (count === 1 ? 'Add 1 passkey' : `Add ${count} passkeys`),
    nothingFound: 'Nothing Pass can import was found in this file.',
    unreadable: 'This file can’t be read: export it again, unencrypted.',
    importing: (done: number, total: number) => `Importing ${done} of ${total}`,
    import: (count: number) => (count === 1 ? 'Import 1 item' : `Import ${count} items`),
    imported: (count: number) => (count === 1 ? '1 item imported.' : `${count} items imported.`),
    failed: 'The import failed',
    exportTitle: 'Export',
    exportDescription:
      'A copy of your whole vault, in the clear: anyone with the file reads every password. Keep it safe, delete it once used.',
    format: 'Format',
    json: 'Pass (.json): everything, to import back',
    csv: 'Spreadsheet (.csv): logins, for other managers',
    password: 'Master password',
    exportButton: 'Download the export',
    exportFailed: 'The export failed',
    wrongPassword: 'This is not your master password.',
  },
  formats: {
    bitwardenJson: 'Bitwarden',
    bitwardenCsv: 'Bitwarden',
    protonJson: 'Proton Pass',
    protonCsv: 'Proton Pass',
    passJson: 'Pass',
    chromeCsv: 'Chrome, Edge or Brave',
    firefoxCsv: 'Firefox',
    onePasswordCsv: '1Password',
    genericCsv: 'a spreadsheet',
  },
};

export type PassMessages = typeof en;
