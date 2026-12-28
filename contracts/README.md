# @ismou-workspace/pass-contracts

The contracts of Ismou's Pass app.

- `.`: its API's DTOs and paths. The server stores what clients encrypted, and reads none of it.
- `./vault`: the end-to-end encryption, what items and settings hold, the generator, codes, matching sites and password health.
- `./items`: the part of the vault that needs no WebCrypto `subtle`, for the phone.
- `./client`: the API's calls and React hooks, shared by the web client and the browser extension.

## Documentation

- [Pass](https://github.com/ismou-workspace/pass/blob/main/docs/pass.md)
- [The platform's documentation](https://github.com/ismou-workspace/sdk/tree/main/docs): architecture, conventions, design system.

## License

[MIT](LICENSE)
