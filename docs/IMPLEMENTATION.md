# Milestone 3 implementation notes

## Data model

The six tables store only bcrypt password hashes, wrapped session keys, encrypted messages, and server-generated timestamps. Names are normalized to lowercase before lookup and signup.

```mermaid
erDiagram
    roles ||--o{ users : grants
    roles ||--o{ role_permissions : has
    permissions ||--o{ role_permissions : assigned
    users ||--o{ chat_sessions : starts
    users ||--o{ messages : sends
    chat_sessions ||--o{ messages : encrypts

    roles {
        integer id PK
        varchar name UK
    }
    permissions {
        integer id PK
        varchar name UK
    }
    role_permissions {
        integer role_id PK,FK
        integer permission_id PK,FK
    }
    users {
        integer id PK
        varchar username UK
        text password_hash
        integer role_id FK
        timestamptz created_at
    }
    chat_sessions {
        integer id PK
        integer user_id FK
        text wrapped_key
        timestamptz started_at
        timestamptz ended_at
    }
    messages {
        integer id PK
        integer chat_session_id FK
        integer sender_id FK
        text encrypted_text
        timestamptz sent_at
    }
```

A composite foreign key from `messages(chat_session_id, sender_id)` to `chat_sessions(id, user_id)` prevents associating a message with another user's session. Message IDs provide a polling cursor. Timestamps use `TIMESTAMPTZ DEFAULT NOW()`; clients do not choose them.

## Requirement mapping

| Requirement | Implementation |
| --- | --- |
| Database built from scratch | [schema](../backend/db/schema.sql) and [seed](../backend/db/seed.sql) |
| User, role and permission storage | [user model](../backend/models/userModel.js) |
| bcrypt cost 12, duplicate signup, generic login errors | [auth routes](../backend/routes/auth.js) |
| Login fixation protection and cookie sessions | Login regenerates the session; the given [server](../backend/server.js) configures the cookie |
| Current permissions checked on the server | [RBAC middleware](../backend/middleware/auth.js) |
| Chat history with dates and times | [message model](../backend/models/messageModel.js), given GET/POST message flow |
| Moderator deletion | DELETE handler in [message routes](../backend/routes/messages.js) |
| Admin list and role changes | [admin routes](../backend/routes/admin.js), [admin page script](../frontend/js/admin.js) |
| Per-session encryption and key wrapping | [Node crypto](../backend/utils/crypto.js), [Python crypto](../socket-engine/crypto_utils.py) |
| One thread per socket connection | [Python TLS server](../socket-engine/server.py) |
| Web/socket interoperability | Both use the same tables, master key, bcrypt hashes and encrypted value format |
| Unit and endpoint evidence | [testing record](TESTING.md) |

## Role matrix

| Permission | user | moderator | admin |
| --- | --- | --- | --- |
| read_messages | Yes | Yes | Yes |
| send_message | Yes | Yes | Yes |
| delete_any_message | No | Yes | Yes |
| manage_users | No | No | Yes |

The browser cannot select a signup role or supply a trusted sender. All new accounts get the user role. Permission queries run on every protected request and every socket send/delete/history poll, so demotion changes access while a user remains logged in. Cached browser role badges are presentation only.

An admin cannot change their own role. Role inputs are validated against the three exact names. A missing permission list denies access. Database failures reach the generic error handler rather than granting access.

## Password and session choices

The five Stage 2 rules score length, uppercase, lowercase, digits, and punctuation. Short passwords remain weak regardless of other classes. At least eight characters and three satisfied rules yield medium strength; all five yield strong. Signup accepts medium or strong passwords.

The browser and backend share a checker. A 72-byte UTF-8 maximum avoids bcrypt truncating a password; multi-byte characters count toward that limit. Passwords are not trimmed before hashing or comparison. Unknown usernames still perform a bcrypt comparison, and validly formed wrong credentials share the same 401 response.

The login route regenerates the cookie session before saving the authenticated ID, username and role. Logging in again retires the previous chat session; logout ends it and destroys the login session. Each new chat session gets a new 32-byte key.

## Encryption and TLS choices

Messages use AES-256-GCM with a fresh random 12-byte IV and a 16-byte authentication tag. All values use `iv:tag:ciphertext` in hex. The master key encrypts the session key's hexadecimal representation. Only that wrapped key reaches the database.

Malformed values and authentication failures are rejected. History returns `text: null, tampered: true` on failure; the browser shows a warning. Node-to-Python and Python-to-Node decryption were exercised with Unicode messages.

HTTPS protects web transport; TLS protects socket transport. The local self-signed certificate includes localhost DNS and 127.0.0.1 IP subject alternative names. The socket client trusts the specified certificate and verifies its hostname; it does not disable certificate verification. Database encryption is server-side encryption at rest, not end-to-end encryption: the servers can read messages.

## Deletion and threading choices

Deletion removes the message row permanently. It gives simple 200/404 behavior and ensures later history queries no longer return the deleted message. Chat session rows remain so surviving history can still be decrypted.

The Python server uses `ThreadingMixIn`. Every accepted connection negotiates TLS in its own thread, owns a database connection, authenticates against the shared users table, and creates a fresh wrapped chat key. A one-second history poll delivers new web or socket messages. A slow unauthenticated peer does not block the accept loop.

## Practical limits

The given web server stores login sessions in memory: restarting it logs everyone out. Web role labels can stay unchanged until the next login even though permissions take effect immediately.

The given browser polls only IDs newer than its cursor. Another client's deletion, or a database edit to an already displayed message, appears after a page refresh. This behavior was retained from the supplied chat script; history queries return current database contents.

The web session's chat row is explicitly ended on logout or re-authentication. Cookie expiry and a crashed process do not provide a guaranteed end-time callback. Python closes its chat session in a finally block on a normal disconnection.

The supplied web GET/POST flow, server, database pool, login guard, chat script and original seven crypto tests were retained. The only functional change to the supplied message router is its requested DELETE implementation. The original Stage 1 source was unavailable, so the new socket engine should be compared with any separate Stage 1 submission before submission.

The personal report, presentation explanation and any required repository commits must reflect the actual work and development history. These notes provide the implemented design and executed evidence.
