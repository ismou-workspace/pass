# Cross-client vectors

`pass-vectors.json` holds what the clients must agree on: the master-key derivation, the vault key wraps, the AES-GCM blob of an item, the recovery key's encoding and the PIN unlock. The web and the extension run on `contracts/src/vault`; the Android client (Kotlin) is tested against this same file, so each side reads the other's blobs.

## How it was generated

`generate.ts` in this folder runs the contracts' own code (`../../src/vault`) and writes the file. From `contracts/`:

```sh
node test/vectors/generate.ts
```

(Node 26 runs TypeScript directly.) Each vector's `check` field says what is exact and what only decrypts:

- **exact**: the output is deterministic from the inputs, so the file stores it and the test recomputes it. Argon2id, HKDF, the recovery key's encoding and the PIN verifier are exact.
- **decrypt only**: the code draws an IV (and, for the wraps, the vault key, the salt and the recovery key) at random, and offers no way to inject them. The blob was produced once and the test only decrypts it. Regenerating replaces these blobs and the random values with new ones.

Regenerating changes the random vectors, so it is a deliberate act: regenerate, run `pnpm test`, and commit the new file with the change that needed it.

## What each vector checks

| Vector                | Check                                    | What it proves                                                                                                                                                                                                                             |
| --------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `argon2id-master-key` | exact                                    | The password (NFD in the file, NFKC before hashing) through Argon2id (64 MiB, 3 passes, 4 lanes, 32 bytes), then HKDF-SHA-256 (info `ismou-pass/master-key`) gives the master key.                                                         |
| `vault-key-wrap`      | decrypt only                             | The vault key unwraps with the master password (Argon2id, then HKDF) and with the recovery key (HKDF, info `ismou-pass/recovery-key`), each with its associated data.                                                                      |
| `aes-gcm-item-blob`   | decrypt only                             | `v1.<iv>.<ciphertext>` (AES-256-GCM, 12-byte IV) opens with its key and `pass:item:<id>`, refuses another id, and holds the item's JSON.                                                                                                   |
| `recovery-key`        | exact                                    | 32 bytes encode to Crockford base32 in groups of four, and decode back from the typed form (lowercase, spaces, `i` for 1, `o` for 0).                                                                                                      |
| `pin-unlock`          | verifier exact, wrapped key decrypt only | The verifier the server is sent (HKDF, info `ismou-pass/pin-verifier`, of the PIN's Argon2id output) and the wrapped vault key (HKDF of the Argon2id output and the server's secret, info `ismou-pass/pin-key`, AAD `pass:vault-key:pin`). |

## Encodings

Every byte string is lowercase hex (`*Hex` fields). Blobs and salts are the wire format: base64url without padding, as the server keeps them (a blob is `v1.<iv>.<ciphertext>`). Text is UTF-8 JSON.
