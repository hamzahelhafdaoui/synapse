# Seal — Encrypted Matrix messaging

Seal is a browser Matrix client with **Megolm end-to-end encryption** via
`matrix-js-sdk` Rust crypto. It talks to any Matrix homeserver (including the
Synapse instance in this repository).

## Features

- Login / registration against a configurable homeserver
- Recovery-key bootstrap + import on sign-in
- Rust crypto (`initRustCrypto`) with IndexedDB key storage
- Secret storage, cross-signing, and key backup bootstrap
- Encrypted DMs and rooms (`m.megolm.v1.aes-sha2`)
- Join by room ID/alias, invite members, leave rooms
- Typing indicators, read receipts, message redact
- Sync + crypto status in the sidebar
- Room search and unread/invite badges
- Local Synapse docker / script stack with encryption-by-default

## Quick start (client)

```bash
cd messenger
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. Default homeserver: `http://localhost:8008`
(override with `VITE_HOMESERVER_URL`).

### One-command local stack

```bash
cd messenger
npm run stack
```

This boots a local Synapse (SQLite) on `:8008` if needed, then starts Vite.

## Local Synapse (Docker)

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

## Scripts

| Command            | Purpose                         |
| ------------------ | ------------------------------- |
| `npm run dev`      | Vite dev server                 |
| `npm run build`    | Typecheck + production build    |
| `npm run preview`  | Serve the production build      |
| `npm run smoke:e2ee` | Two-user encrypt/decrypt check |
| `npm run stack`    | Local Synapse + Vite            |

## Notes

- Matrix E2EE is **client-side**. Synapse stores ciphertext only.
- Save the recovery key Seal shows after first crypto bootstrap.
- The COOP/COEP headers in Vite are required for the crypto WASM module.
- Dev proxy forwards `/_matrix` and `/_synapse` to the homeserver when useful.
