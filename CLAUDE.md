# Pass

An app of Ismou. A password manager, end-to-end encrypted, and its browser extension.

- `api/`: its server (Hono, `@ismou-workspace/app-server`), which serves the built web client
- `web/`: its web client (Vite, React, `@ismou-workspace/app-react`, `@ismou-workspace/ui`)
- `extension/`: the browser extension (WXT, Manifest V3, Chrome and Firefox), a native client of the platform
- `contracts/`: `@ismou-workspace/pass-contracts` (private): the API's DTOs, the vault (`./vault`: encryption, items, generator, codes, matching), the client both clients share (`./client`)
- `ui/`: `@ismou-workspace/pass-ui` (private): what the web client and the extension both draw
- `ismou-app.json`, `icon.svg`: how the marketplace shows it (`pnpm package` adds its bundle)
- `Dockerfile`: to run it on a server of its own

Each document lives in one repository, never copied: link to it. The platform's documentation (architecture, conventions, design system) is the SDK's: https://github.com/ismou-workspace/sdk/tree/main/docs. Read it before changing anything: its conventions are binding. This app's own documentation: `docs/pass.md`, which says where Pass departs from the common case (no entities, search on the device, no assistant dock) and why.

## Security in one breath

The server never reads what it keeps: everything is encrypted on the devices with the vault key, itself wrapped by the master password (Argon2id) and the recovery key. Never send anything readable to the server, never log a secret, never weaken the KDF floor, bind every blob to its id (associated data), and fill a login only into frames of its own site. A change to the item schemas only adds fields (with defaults), and they keep the keys they don't know (`.loose()`): devices read and write each other's items.

## UI in one breath

The app only assembles `@ismou-workspace/ui` components; anything visual used twice, or missing a feature, goes into the design system (the SDK), never into a one-off here; what the web client and the extension both draw goes into `ui/`. Spacing comes from `Stack` / `Inline` gaps, never from margins. Tailwind's scale only, no arbitrary values, no workaround styling. The extension's in-page mark and frames are drawn in a closed shadow root: the only hand-written styles of the repository.

## Toolchain

Node 26 LTS (`.node-version`), pnpm 11. On this Windows machine Node 26 isn't the default. In Git Bash, `source ../scripts/env.sh` (the workspace folder's) puts it first, and pnpm works; in PowerShell, prefix commands with:

```powershell
$env:PATH="$env:APPDATA\fnm\node-versions\v26.14.0\installation;$env:PATH"
```

The workspace folder also has `scripts/status.sh` (every repository's state), `scripts/ship.sh` (push `main`, then the tag) and `scripts/bump-catalog.sh`; see its `CLAUDE.md`.

## Commands

- `pnpm install`
- `pnpm dev`: the API (4900) and the web client (http://localhost:5182, proxying the API) in watch mode. It needs the core: run `pnpm dev` in the core's repository too
- `pnpm --filter @ismou-workspace/pass-extension dev` (or `dev:firefox`): the extension with live reload
- `pnpm typecheck` / `pnpm test` / `pnpm lint` / `pnpm format`
- `pnpm build`, then `pnpm start`: the built server (`PUBLIC_URL`, `CORE_URL`); the extension in `extension/.output`
- `pnpm package` (after `pnpm build`): its marketplace bundle and package file, in `dist/`
- `pnpm --filter @ismou-workspace/pass-api db:generate`: generates migrations after changing entities

## Good to know

- Biome also formats Markdown: run `pnpm format` before `pnpm lint`, docs included.
- The platform's packages come from npm (`@ismou-workspace/*`, versions in `pnpm-workspace.yaml`'s catalog). `release.yml`, `ci.yml` and `sdk-refresh.yml` are the same files as every app's; `extension.yml` is Pass' own.
- The extension's Chrome id comes from the public `key` in `wxt.config.ts`, its Firefox id is `pass@ismou.net`: the core's built-in client `ismou-pass-browser` names the addresses both send sign-ins back to. Changing either means changing the core.
- Releasing: set the version in `ismou-app.json`, `contracts/package.json` and `extension/package.json`, commit, then tag it (`v0.2.0`) and push the tag (see `README.md`). How a change crosses repositories, and what to check before publishing: the SDK's [releasing](https://github.com/ismou-workspace/sdk/blob/main/docs/conventions/releasing.md).
