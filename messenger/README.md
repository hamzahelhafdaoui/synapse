# Seal — Encrypted Matrix messaging

Seal is a browser Matrix client with **Megolm end-to-end encryption** via
`matrix-js-sdk` Rust crypto. It talks to any Matrix homeserver (including the
Synapse instance in this repository).

## What you get

- Login / registration against a configurable homeserver
- Rust crypto (`initRustCrypto`) with IndexedDB key storage
- Secret storage + cross-signing bootstrap on first sign-in
- Encrypted DMs and rooms (`m.megolm.v1.aes-sha2`)
- Local Synapse docker stack with encryption-by-default

## Quick start (client)

```bash
cd messenger
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. Default homeserver: `http://localhost:8008`
(override with `VITE_HOMESERVER_URL`).

## Local Synapse

```bash
cd messenger
docker compose up -d
```

First boot generates signing material under `synapse-data/` if missing. If
Synapse complains about a missing signing key:

```bash
docker compose run --rm synapse generate
# then re-apply encryption_enabled_by_default_for_room_type: "all"
# and enable_registration settings from synapse-data/homeserver.yaml
docker compose up -d
```

Create two accounts in Seal, start an encrypted DM, and confirm the gold lock
indicator plus the “Megolm end-to-end encryption on” status.

## Scripts

| Command        | Purpose                |
| -------------- | ---------------------- |
| `npm run dev`  | Vite dev server        |
| `npm run build`| Typecheck + production |
| `npm run preview` | Serve the build     |

## Notes

- Matrix E2EE is **client-side**. Synapse stores ciphertext only.
- Save the recovery key Seal shows after first crypto bootstrap.
- The COOP/COEP headers in Vite are required for the crypto WASM module.
