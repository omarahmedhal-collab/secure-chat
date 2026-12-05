# Executed checks

Checks completed on 5 December 2026 on Windows with Node 24.23.0, PostgreSQL 19, and Edge. Socket interoperability used Python 3.13.16 from the installed pgAdmin runtime. All database checks used separate disposable databases on a temporary PostgreSQL cluster bound to 127.0.0.1:55432.

## Unit tests

`npm test`: **28 passed, 0 failed**.

| Area | Cases | Result |
| --- | --- | --- |
| Original crypto tests | Random 32-byte keys; Unicode round trip; packed format; fresh IV; wrong key; tampering; wrapping round trip | 7 passed |
| Additional crypto validation | Empty text; malformed hex/truncated tag; invalid master key; invalid wrapped key size | 4 passed |
| Password strength | Short mixed password; abc; medium; strong; missing-rule feedback; empty/space/non-string; very long; bcrypt Unicode byte boundary | 8 passed |
| RBAC | All roles read/send; moderator delete only; user restrictions; admin permission; malformed lists; exact names; anonymous login guard; live permission reload; database failure | 9 passed |

## Real HTTPS and PostgreSQL endpoint tests

[integration/check-api.js](../integration/check-api.js) completed **12 scenarios plus the overall wrapper: 13 passed, 0 failed**.

| Test | Identity | Expected and observed |
| --- | --- | --- |
| GET messages, GET admin users, GET me | Anonymous | 401 |
| Invalid username or weak-password signup | Anonymous | 400 |
| Password-strength endpoint | Anonymous | strong for the test strong password |
| Signup with browser-supplied admin role | Anonymous | 201 with role user; no hash returned |
| Stored password | Newly registered user | bcrypt cost 12 hash, never plaintext |
| Duplicate normalized username | Anonymous | 409 |
| Wrong username and wrong password | Anonymous | Identical 401 JSON |
| Missing login input | Anonymous | 400 |
| Successful login and re-login | Each role | 200; new cookie; old cookie rejected |
| HTTPS session cookie | Logged-in user | Secure, HttpOnly, SameSite=Strict |
| Send with a forged sender | user | 201 with authenticated sender |
| Stored message | user | Hex ciphertext and database timestamp |
| History from another account | moderator | Original Unicode message decrypted |
| Invalid history cursor/limit or blank text | user | 400 |
| DELETE message | user | 403 |
| GET admin users | user and moderator | 403 |
| GET admin users | admin | 200 without hashes |
| PATCH own role | admin | 400 |
| PATCH unknown role | admin | 400 |
| PATCH nonexistent target | admin | 404 |
| Promote and demote an already logged-in user | admin/user | Permission changes apply immediately |
| Change stored ciphertext | user reading history | null text and tampered=true |
| DELETE invalid ID, existing ID, deleted ID | moderator | 400, 200, 404 |
| Logout, protected read, re-login/send | user | 200, 401; old row ended; fresh key |

## Threaded TLS integration

The endpoint suite starts [check-socket.py](../integration/check-socket.py). It passed these assertions:

| Check | Observed |
| --- | --- |
| Local TLS certificate and hostname verified | Pass |
| Another client logs in while the first is still unauthenticated | Pass |
| Python reads/decrypts a Node message | Pass |
| Node reads/decrypts a Python message | Pass |
| Concurrent clients receive the same new message | Pass |
| Two connections for the same account have different unwrapped keys | Pass |
| User attempts socket delete | 403 |
| Moderator sends and deletes a dedicated socket message | Pass |
| Demotion affects an existing socket connection | 403 on its next delete |
| Connections quit and their finally cleanup runs | Pass |

## Edge browser test

[check-browser.js](../integration/check-browser.js): **1 scenario passed, 0 failed**. It used the actual signup and login forms, checked weak/strong feedback, sent an HTML-looking message that rendered as text without creating an image element, verified normal users lacked admin/delete controls, promoted a registered account, saved another user's role through the admin UI, verified self-role controls were disabled, and checked chat/admin horizontal layout at 390px. No page JavaScript errors occurred.

## Reproduce

Unit tests need no running database:

```powershell
npm test
```

For real integration tests, create a separate database whose name ends in `_test`, run schema.sql and seed.sql in it, and create an ignored `.env.test`:

```dotenv
RUN_INTEGRATION=1
DB_HOST=localhost
DB_PORT=5432
DB_NAME=secure_chat_m3_test
DB_USER=postgres
DB_PASSWORD=your_local_database_password
SOCKET_PYTHON=C:/path/to/python.exe
```

Use the Python environment with the socket requirements installed. Create the local certificate first. The suite supplies random test master/session secrets internally and starts its web test server on 3303 and socket test server on 55001. Those ports must be free.

With Node 20.6+:

```powershell
node --env-file=.env.test --test integration/check-api.js
```

The local launcher also accepts `integration` and injects the tested Python runtime. It still requires your `.env.test` database settings.

For the browser scenario, run the preview web server and create an ignored `.env.preview` matching its disposable database, encryption settings and port. Then:

```powershell
$env:RUN_BROWSER = '1'
node --test integration/check-browser.js
```

This test uses installed Edge. Only its test browser context permits the local self-signed web certificate. The socket test continues to verify certificates normally.

The first Python 3.15 native cryptography import was rejected by Windows Application Control, even outside the sandbox. Python 3.13's already-installed cryptography worked; two database/environment packages were installed in the ignored `.socket-test-deps` folder for that test runtime. The optional [Python launcher](../scripts/run-python.py) supports such an embedded runtime without modifying its installation or system security policy.
