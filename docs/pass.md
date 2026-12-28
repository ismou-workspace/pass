# Pass

Pass is Ismou's password manager: logins (username, email, password, two-factor secret, websites, passkeys, password history), cards, identities and notes, each with fields of its own, in vaults; a browser extension for Chrome and Firefox fills them in, saves the new ones and keeps passkeys. Its server never reads what it keeps.

The platform's documentation (architecture, conventions, design system) is the SDK's: https://github.com/ismou-workspace/sdk/tree/main/docs. This page says what Pass adds to it, and where it departs from the common case.

## Parts

| Folder       | Package                           | What                                                                                                                                                   |
| ------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `api/`       | `@ismou-workspace/pass-api`       | The server: each account's encrypted records, revisions, the trash, PIN secrets. Serves the web client.                                                |
| `contracts/` | `@ismou-workspace/pass-contracts` | The API's DTOs (`.`), the vault (`./vault`: encryption, items, generator, codes, matching sites), the client both clients share (`./client`). Private. |
| `ui/`        | `@ismou-workspace/pass-ui`        | What the web client and the extension both draw with `@ismou-workspace/ui`: an item's details and form, the generator, the unlock form. Private.       |
| `web/`       | `@ismou-workspace/pass-web`       | The web client: setting up, unlocking, items, vaults, password health, generator, settings (framed by Settings or not), import and export.             |
| `extension/` | `@ismou-workspace/pass-extension` | The browser extension (WXT, Manifest V3): Chrome and Firefox.                                                                                          |

## End-to-end encryption

Nothing readable leaves a device. A random **vault key** (AES-256-GCM, WebCrypto) encrypts every item, vault and the settings; it is kept twice, wrapped:

- by the **master password**: Argon2id (`hash-wasm`; 64 MiB, 3 passes, 4 lanes, the minimum clients accept, so a server can't weaken it), then HKDF-SHA-256;
- by the **recovery key**: 32 random bytes shown once, in Crockford's base32 (`XXXX-XXXX-…`), which sets a new master password when it is forgotten.

Every blob is `v1.<iv>.<ciphertext>` with associated data naming what it is (`pass:item:<id>`, `pass:vault:<id>`, `pass:settings`…): the server can't swap one for another. Ids are chosen by the clients (UUIDs), so each blob is bound to its id before it is sent. A wrong master password fails the wrapped key's tag: there is no password hash anywhere, signing in is the platform's.

Records keep the keys their client doesn't know (every schema of an item, a vault, the settings is `.loose()`): an older client that reads and writes an item again never erases a newer client's fields.

The server sees: which account, item ids, their vault's id, their revision, dates, whether they are in the trash (it empties the trash after 30 days). Writes name the revision they read: another device's change in between is a `409`, never overwritten.

**PIN** (per device, optional; six digits, typed in a box each, unlocking on the last one): the vault key wrapped by a key made of the PIN (Argon2id) and of a secret the server keeps per device (`unlock_keys`), released only against the PIN's verifier, forgotten after 5 wrong tries in a row. Neither side alone can brute-force it: the server never sees the device's blob or salt, the device can't try PINs without the server counting.

**Locking**: the web keeps the key in memory only, non-extractable (a reload locks; auto-lock after 5 min to 4 h idle, 15 min by default, put off an hour at most by typed text that isn't saved; `L`, or the bar's "Lock Pass", which goes to `/lock`). A lock is told to every other Pass page of the browser (`BroadcastChannel`; a message can only lock). The extension keeps the key in its session storage (memory, gone with the browser; auto-lock after 4 h by default, and when the computer locks).

**The clipboard**: a password or code copied is cleared 30 seconds later. A web page may write only while it has the focus, so without it the clearing waits for the focus to come back; the extension clears from its background (an alarm), window closed or not. Neither reads the clipboard, so what was copied since may be erased too. Usernames and sites are never cleared.

**What the encrypted settings hold**: the sign-up email, the sites and Android apps where Pass never offers to save, the generator's options and its last 20 passwords, whether sites' icons show, the last breach check (when, and which items by id with a fingerprint of the password found, so a changed password drops its result), and when the recovery key was used (until a new one is made). The delay before locking and the PIN are each device's own, not there.

## Departures from the common case, and why

- **No entity types.** The core routes and searches entities it can read; Pass' are encrypted. Items are the app's own data, under live-update topics (`vault-key`, `vaults`, `items`, `settings`): the web client stays live through the platform's stream like any other app.
- **Search is on the device** (the lists, and the bar's search, which the page answers itself with `usePageLocalSearch`: at most eight titles and item addresses, nothing else of them; while locked, only that it is): no `GET /api/search`.
- **A locked index, on Android only** (opt-in, with biometric unlock): the Android app keeps each item's title, username and addresses, sealed by a device key that needs no prompt, so suggestions and the list show while the phone is locked. No secret is kept there; the trade-off is written in `mobile/docs/pass.md`.
- **Nothing for the assistant**: what a page tells the bar can reach a model, so a page of Pass gives its title, "Pass", and nothing it holds.
- **No activity**: the activity namespaces belong to entity types.
- **Sites' icons, fetched by the server** (`GET /api/site-icons/:host`, `fetchFromPublicWeb`): the page's best `<link rel="icon">` (never SVG), else `/favicon.ico`, else its registrable domain's, eight sites at a time, kept in memory a week (a site without one, six hours; a site not reached, two minutes, logged: a restart or a network hiccup never leaves letters for hours). Sites never see who asks; Pass' server learns the names of the logins' sites, which it otherwise never reads, so the setting "Show sites' icons" turns them off (they're on by default).

## Settings, framed or not

Pass' settings are `/settings` and, for the core's Settings to frame, `/settings/frame[/<page>]` (the pages: `extension`, `phone`, `never-saved`); the server lets only that path be embedded. The frame trusts its parent only, at the core's address, and sends it only its page, its height and whether a dialog is open. It has a vault session of its own: while locked, what needs the key is off, and unlocking happens in the frame. A frame can't sign in by itself: signed out, it opens Pass in a new tab.

## The browser extension

Named **Ismou Pass** wherever it speaks for itself (the browser's lists and toolbar, its popup, its menus and prompts in pages): there it stands outside Ismou's own pages, so its name says where it comes from. What it points at inside Ismou keeps the app's name ("Open Pass", "Set up Pass"). A **native client** of the platform (see the SDK's Authentication › Native clients), built into every core as `ismou-pass-browser` (`apps: ["pass"]`): it signs in with the core (PAR, PKCE, `offline_access`, `identity.launchWebAuthFlow`), back to the browser's claimed address for it — Chromium's `https://bkkhmjadciohmapinhnpochajdginfim.chromiumapp.org/oauth` (the id pinned by the public `key` in `wxt.config.ts`), Firefox's `https://37a100d55660164522fedf379bac51a1c1d2b642.extensions.allizom.org/oauth` (the SHA-1 of `pass@ismou.net`). It finds Pass in the launcher and opens a native session there (session code, `POST /api/platform/native-sessions`).

- **Background**: the only holder of the refresh token (it rotates: one refresh at a time); the vault decrypted in memory (encrypted on disk for a fast start); the suggestions, the fills, the submissions, the passkeys; the toolbar icon's mark at its bottom right, drawn into the icon (the same in every browser): a padlock while locked, else the count of the site's logins; the `Ctrl+Shift+L` command.
- **Popup** (380×580): "This site" first (the tab's logins, then cards and identities for its forms), or "All" (with a filter by kind, favourites first); an item opens in its place, as do forms, the generator and the settings; at the bottom, the bar holds the search and new items. Filling copies the one-time code. A new item's text is kept in the session storage until saved, and removed on locking. Offline, it reads the device's encrypted copy. Vaults, password health, import and security open the web.
- **Content script** (every frame): reads fields and forms (`autocomplete`, types, names, labels, words around, English and French: sign-in, sign-up, password change, one-time code, card, identity), shows Pass' icon at the end of the fields it fills (closed shadow root; the number of the site's logins shows on the toolbar only, never in the page), fills as typing would, hears submissions.
- **Frames in the page** (`menu.html`, `notification.html`): extension pages, so the page can't read them; each opens with a one-time token the background issued for that frame. The suggestions list the site's logins (by registrable domain, `tldts` with private suffixes), a generated password and the sign-up email on sign-ups, codes on code fields, cards and identities on their forms, passkeys when the page asked for one; none: "No item for this site". Locked, with a PIN on this browser, the menu holds six small boxes and nothing else; the last digit unlocks, the suggestions following. The background tries the PIN and keeps the vault key: the frame never holds it (nor the settings: the background tells it whether to show sites' icons). Opened by the field's icon, the frame asks the page for the keyboard and the first box takes it; opened by a field's focus, it never takes it. Without a PIN, or after too many wrong ones, a button opens the popup for the master password. The notification (top right, surviving one navigation after a submission, leaving after 30 seconds without the pointer unless a passkey or a locked vault waits) saves a new login in one click, updates a changed password, or never asks again for the site.
- **Passkeys**: a script in the page's world wraps `navigator.credentials.create/get`. Pass makes ES256 passkeys (none attestation, its AAGUID, backup flags), keeps them in the login, signs with them; the page's origin is the frame's as the browser names it, the relying party id the host or a registrable domain above it. "Use another device or key" gives the call back to the browser's own WebAuthn, untouched; so does a site Pass has nothing for.
- **Permissions** beyond the pages: `clipboardWrite`, and `offscreen` on Chrome (which writes the clipboard from an offscreen document, Firefox from its background page); Chrome 120 at least (alarms of half a minute).
- Logins fill only frames of their own site, and never an HTTP page with an HTTPS site's login; cards and identities filled from the popup go to the page itself, not to the frames it holds (a payment frame's own field menu fills it). Secrets reach a content script only to be filled, never the page or the frames.
- **The master password is never typed in a page's frame**: the page around could lay a field of its own over it. A PIN is (in the suggestions): alone it opens nothing, it unwraps only this browser's copy of the key with the server's secret, which the server forgets after a few wrong tries. The notification offers "Unlock Pass", which opens the popup; it follows once unlocked. Locked, a passkey request the page makes on its own (conditional) goes to the browser's own WebAuthn, and a prompt offers "Use another device or key"; closing Pass' prompt always does.
- The background sleeps between events (Manifest V3): open frames keep it awake, and logins waiting for an answer are kept in its session storage.

### Installing it

- **Chrome, Edge, Brave**: `pnpm --filter @ismou-workspace/pass-extension build`, then Extensions › Developer mode › Load unpacked › `extension/.output/chrome-mv3`. Its id stays `bkkhmjadciohmapinhnpochajdginfim` wherever it is unpacked. Each release attaches `ismou-pass-<version>-chrome.zip` (unzip, then load it).
- **Firefox**: release builds install signed add-ons only. Sign it once, unlisted, with an addons.mozilla.org API key: `WEB_EXT_API_KEY=… WEB_EXT_API_SECRET=… pnpm --filter @ismou-workspace/pass-extension sign:firefox`, then open the `.xpi` it writes in `extension/.output`. With the repository's secrets `AMO_JWT_ISSUER` and `AMO_JWT_SECRET`, each release attaches a signed `.xpi`. Firefox Developer Edition takes the unsigned build (`xpinstall.signatures.required` off), and `about:debugging` loads it until restart.

## Import and export

Read in the browser, never sent anywhere as such: Bitwarden (JSON, with passkeys; CSV), Proton Pass (its zip, with passkeys: their `content` is MessagePack in MessagePack, the key as COSE parameters turned into PKCS#8; CSV), 1Password, Chrome/Edge/Brave and Firefox CSVs, any spreadsheet whose headings say what they hold. An item Pass already has (the same values, not in the trash) isn't made twice: importing a file again adds the passkeys it brings to logins Pass has, and nothing else. Export: Pass' JSON (every vault and item, imported back as is) or a CSV of logins, after the master password. Items are encrypted in the browser and written in groups of 100, each whole or not at all: an import stopped part way can be tried again without duplicates, and a finished one undone.

## The Android app

Ismou Pass on Android (`net.ismou.pass`, in the mobile repository, `apps/pass`) keeps the vault on the phone with the same encryption, and fills it in every app and browser: an Android autofill service (its matches in the keyboard's suggestion strip from Android 11, the popup otherwise), and a Credential Manager provider for passwords and passkeys (Android 14+). It unlocks with the master password, or with a fingerprint or face where the phone allows it. DuckDuckGo is a browser of its own for it, as Chrome and Firefox are. Its design is in the mobile repository's `docs/pass.md`. It reads and writes the same encrypted data as the web and the extension.

## Not yet

Sharing items or vaults with other accounts, attachments, email aliases (Mail could provide them), rotating the vault key.
