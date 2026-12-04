# Groundwork Matrix homeserver (Synapse)

This folder is **not** a separate messaging app. It is a local/dev Synapse
homeserver package for **Groundwork** encrypted DMs.

Groundwork’s DM UI lives in the Groundwork app (`praxis`) at `/messages/client`.
Synapse only stores Matrix ciphertext and metadata.

## Run

```bash
cd messenger
docker compose up -d
```

Homeserver client API: `http://localhost:8008`

Point Groundwork at it:

```bash
MATRIX_HOMESERVER_URL=http://127.0.0.1:8008
MATRIX_SERVER_NAME=localhost
# optional but recommended for account provisioning:
MATRIX_ADMIN_TOKEN=...
```

Registration is open in this development config. Do not use it in production.
