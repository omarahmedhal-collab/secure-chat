# Secure Chat - Milestone 3

A PostgreSQL-backed chat application with bcrypt passwords, cookie login sessions, three roles, AES-256-GCM envelope encryption, an admin panel, and a threaded Python TLS socket engine.

This branch builds on `miletstone2`. The completed Milestone 2 password rules and form behavior are carried forward; the Stage 2 implementation remains on its own branch.

## Setup

Use Node.js 20.6 or newer for the development tools (Node 24 was tested), PostgreSQL with pgAdmin, and Python for the socket engine.

1. Run `npm ci`.
2. Run `npm run setup:env` to create an ignored `.env` with random session and master secrets. Existing secrets are never overwritten.
3. Set the PostgreSQL connection values in `.env`, including `DB_PASSWORD`. Use a separate database named `secure_chat_m3` so the Stage 2 database is retained.
4. In pgAdmin, create `secure_chat_m3`, then run [schema.sql](backend/db/schema.sql) followed by [seed.sql](backend/db/seed.sql). The schema is for a new database; the seed can be rerun.
5. Run `npm start` and open http://localhost:3000. When certificate files exist, use https://localhost:3000 instead.
6. Register through the website. To make your registered account an admin, replace the username below and run the query in pgAdmin:

```sql
UPDATE users
SET role_id = (SELECT id FROM roles WHERE name = 'admin')
WHERE username = 'your_registered_username';
```

Log in again after the first promotion so the displayed role badge updates. Authorization is reloaded from the database on every protected request.

Stage 2 scrypt accounts are not bcrypt accounts; register new accounts in this database.

## HTTPS and certificates

Private keys and certificates are not committed. In a new checkout, create a localhost development certificate with OpenSSL:

```text
openssl req -x509 -newkey rsa:2048 -nodes -keyout certs/key.pem -out certs/cert.pem -days 365 -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"
```

Alternatively, with the Python socket dependencies installed, run `python scripts/create-certificate.py`. The helper refuses to replace an existing certificate or key.

Restart the web server after creating the certificate. A self-signed certificate causes a browser warning; for localhost development, choose Advanced, then Proceed to localhost. The socket client explicitly trusts the certificate and verifies its hostname.

## Socket server and client

The original Stage 1 source was not present in the coursework folder. [socket-engine/](socket-engine/) supplies a complete Python engine following [the integration guide](docs/INTEGRATION.md).

Create a virtual environment and install its requirements:

```powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r socket-engine/requirements.txt
.venv\Scripts\python.exe socket-engine/server.py
```

In another terminal:

```powershell
.venv\Scripts\python.exe socket-engine/client.py
```

On macOS or Linux, use `.venv/bin/python` instead.

Use the same account as the website. Type a message, `/delete ID` as a moderator/admin, or `/quit`. The server and web app load the same `.env`, share the database, and use the same master key.

The socket server defaults to TLS on 127.0.0.1:5000 and refuses to start without a certificate. Each client gets its own thread, database connection and random chat key.

## Tests

```text
npm test
```

The 28 unit tests include the seven original encryption tests.

[TESTING.md](docs/TESTING.md) records executed PostgreSQL/HTTPS, concurrent socket, and Edge browser checks, with reproduction commands. Real database tests require a separate disposable database ending in `_test`; certificate files and Python dependencies are also required.

[IMPLEMENTATION.md](docs/IMPLEMENTATION.md) contains the ER diagram, requirement mapping, permission matrix, design decisions, and known starter limitations.

## Local Windows launcher

With Node on PATH, these commands work from the project folder:

```powershell
.\scripts\run.cmd start
.\scripts\run.cmd test
.\scripts\run.cmd socket
.\scripts\run.cmd client
```

The launcher can also read ignored local runtime configuration on the original development computer. That machine used an installed Python 3.13 runtime because Windows Application Control blocked its Python 3.15 cryptography build. Fresh clones should create their own virtual environment.

The optional `preview` and `browser` modes require an ignored `.env.preview` and a separately configured disposable database. The `integration` mode requires an ignored `.env.test`; see the testing guide.

## Secrets and local data

Never commit `.env`, database passwords, private certificate keys, runtime configuration, or dependency folders. Only [.env.example](.env.example) with placeholder values belongs in Git.

Back up `MASTER_KEY` privately: changing or losing it makes existing encrypted history unreadable. Login sessions are stored in memory, so restarting the web server logs everyone out.
