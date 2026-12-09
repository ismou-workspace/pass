# Pass

Your passwords, codes and passkeys, end-to-end encrypted, and a browser extension for Chrome and Firefox that fills them in. An app of [Ismou](https://github.com/ismou-workspace/core): see [`docs/pass.md`](docs/pass.md), and the platform's documentation in [the SDK](https://github.com/ismou-workspace/sdk/tree/main/docs).

## Install

Install it from Ismou › Admin › Marketplace, from this repository's address. Or run it on a server of its own, `ghcr.io/ismou-workspace/pass` (`PUBLIC_URL`, `CORE_URL`, a volume on `/data`), and enroll it from its address in Admin › Applications.

The browser extension signs in with your Ismou account (every core knows it: `ismou-pass-browser`). Each release attaches it; see [Installing it](docs/pass.md#installing-it).

## Develop

Node 26 and pnpm 11, and [the core](https://github.com/ismou-workspace/core) running with its own `pnpm dev`.

```sh
pnpm install
pnpm dev   # http://localhost:5182, proxying its API on 4900
pnpm --filter @ismou-workspace/pass-extension dev   # the extension, in a Chrome WXT opens
```

Then:

```sh
pnpm lint && pnpm typecheck && pnpm test
pnpm build && pnpm package   # dist/: its marketplace bundle and package file; extension/.output: the extension
```

## Release

Set the version in `ismou-app.json`, `contracts/package.json` and `extension/package.json`, commit, then tag it (`v0.2.0`) and push the tag: `release.yml` attaches the bundle to a GitHub release, names it in `ismou-app.json` on `main` and publishes `ghcr.io/ismou-workspace/pass`; `extension.yml` attaches the extension's builds.

## License

[MIT](LICENSE)
