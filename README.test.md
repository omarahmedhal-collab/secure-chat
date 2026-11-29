# Secure Chat

KH4021SCN Introduction to Programming. Web component of the secure chat application.

## Run it

You need Node.js 18 or newer and a running PostgreSQL server. For a fresh setup, create a `.env` file next to `package.json` with your PostgreSQL credentials.

```dotenv
DB_USER=your_postgres_username
DB_PASSWORD=your_postgres_password
```

The defaults are `localhost` for `DB_HOST`, `5432` for `DB_PORT`, `secure_chat` for `DB_NAME`, and `3000` for the app's `PORT`. Add any of these variables to `.env` if you need a different value.

```bash
npm install
npm run db:setup
npm start
```

Open http://localhost:3000 in your browser.

The pages use plain HTML forms, the browser's built-in password strength meter, and a small shared stylesheet. The scripts use direct requests and simple loops. Password hashing, server validation, and parameterized SQL are kept in place.

- `/` (index.html): login page
- `/signup.html`: signup page with password strength meter
- `/chat.html`: chat history, message form, and logout

Create an account on the signup page, then log in with the same credentials. All accounts have the same chat features. PostgreSQL stores accounts and messages across server restarts.

## Folder structure

```
secure-chat-starter/
├── package.json
├── backend/
│   ├── server.js             <- Express app, serves frontend + API
│   ├── routes/
│   │   ├── messages.js       <- PostgreSQL message history and posting
│   │   └── auth.js           <- signup, login, password-strength
│   └── db/
│       ├── db.js             <- PostgreSQL connection pool
│       ├── schema.sql        <- Stage 3 database schema
│       ├── seed.test.sql     <- optional sample chat history
│       └── setup.test.js     <- database and schema setup command
├── test/                     <- password checker and HTTP API tests
└── frontend/
    ├── index.html            <- login page
    ├── signup.html           <- signup page + strength meter
    ├── chat.html             <- chat UI
    ├── css/style.css         <- basic shared and responsive styles
    └── js/
        ├── chat.js           <- chat history, message sending, and logout
        ├── login.js          <- login form
        ├── passwordStrength.js <- shared browser and backend rules
        └── signup.js         <- live strength meter and signup form
```

## Message API

The two REST API endpoints are fully implemented:

| Method | URL | Body | Success | Errors |
|---|---|---|---|---|
| GET | `/api/messages` | none (optional `?limit=20`) | 200 `{ count, messages }` | 400 bad limit |
| POST | `/api/messages` | `{ "sender": "omar", "text": "Hi" }` | 201 `{ message }` | 400 invalid input, 404 unknown sender |

Replace `your_username` with an account you created to try the API from a terminal.

```bash
curl http://localhost:3000/api/messages
curl -X POST http://localhost:3000/api/messages -H "Content-Type: application/json" -d '{"sender":"your_username","text":"Hello"}'
```

## Authentication API

| Method | URL | JSON body | Success | Errors |
|---|---|---|---|---|
| POST | `/api/auth/password-strength` | `{ password }` | 200 `{ score, strength, feedback }` | 400 missing or non-string password |
| POST | `/api/auth/signup` | `{ username, password }` | 201 `{ id, username }` | 400 invalid input or weak password, 409 taken username |
| POST | `/api/auth/login` | `{ username, password }` | 200 `{ username }` | 401 invalid username or password |
| GET | `/api/auth/users` | none | 200 `{ users }` with usernames only | 500 database error |

Usernames contain 3–20 ASCII letters, digits, or underscores. The server trims surrounding spaces and stores them in lowercase, so sign-in and duplicate checks are case-insensitive. The server hashes passwords with scrypt and a random salt per account. The chat page uses the username saved in localStorage, and logout clears it. The Stage 2 message API takes the sender in the request body.

## Stage 2 report

### Password strength rules

The browser and server run the same checker. It awards one point each for a minimum of eight characters, an uppercase letter, a lowercase letter, a decimal digit, and a punctuation character or symbol. Length is measured in Unicode code points. The minimum blocks very short passwords, while the character checks give immediate feedback about which criteria are missing. The 128-character maximum lets users enter long passphrases and sets a bound on the input sent to the password hashing function.

Strong passwords meet all five rules. Medium passwords meet the length minimum and any two or three of the other rules. Short passwords, passwords meeting fewer than three rules, and passwords over the maximum are weak. Signup accepts medium and strong passwords, and keeps any spaces the user enters as part of the password.

### Unit and endpoint test results

Run the suite with `npm test`. The HTTP tests use a temporary schema inside the configured database. The database account needs permission to create schemas there.

| Test | Expected result | Actual result |
|---|---|---|
| Checker with weak, medium, and strong examples | Returns the expected rating, score, and missing rules | Pass |
| Checker with a short, mixed-character password | Weak and prompts for eight characters | Pass |
| Checker with empty and spaces-only input | Weak | Pass |
| Checker at 128 characters and with a very long password | Accepts the boundary and flags excess length | Pass |
| Checker with Unicode letters, digits, and symbols | Counts code points and recognizes each character class | Pass |
| Login, signup, and chat pages | HTTP 200 for all three HTML pages | Pass |
| Password-strength endpoint with valid strings | HTTP 200 with the shared checker's result | Pass |
| Password-strength endpoint with missing or non-string input | HTTP 400 | Pass |
| Signup, login, and chat with a new account | HTTP 201 for signup, 200 for login, 201 to send a message, and 200 to retrieve it. Signup returns public user fields only. | Pass |
| Chat user list | HTTP 200 with usernames only from PostgreSQL | Pass |
| Existing database update | Removes the old account role column, preserves accounts and messages, and can run twice | Pass |
| Message history with a limit | Returns the latest messages in chronological order | Pass |
| Signup with a medium password | HTTP 201 | Pass |
| Signup with invalid usernames or passwords | HTTP 400 with feedback for weak passwords | Pass |
| Signup with a reserved username or concurrent attempts at one name | HTTP 409 for the duplicate and exactly one HTTP 201 for concurrent signup | Pass |
| Login with wrong credentials or invalid fields | Same generic HTTP 401 response | Pass |
| Malformed or oversized JSON | HTTP 400 or 413 with a generic message | Pass |
| Chat with invalid limits, empty messages, or unknown senders | HTTP 400 for invalid input and 404 for unknown senders | Pass |

Headless Chrome verified the live meter, password confirmation, signup, login, user list, message sending, and logout at mobile and desktop widths.

## Stage 3 database

[schema.sql](backend/db/schema.sql) is the Stage 3 submission file. It defines users, messages, and the foreign key from each message to its sender.

`npm run db:setup` applies the schema and creates the configured database if it is missing and the database account has permission to create it. It also removes the old account role column from existing databases while keeping accounts and messages. In pgAdmin, you can also create `secure_chat` and run `schema.sql` in its Query Tool. An existing database can be reused if it has this schema.

Run `npm run db:setup -- --seed` to add sample users and chat history. The sample accounts have no login credentials. The app checks the connection with `SELECT NOW()` at startup.

All 18 tests passed against the configured local `secure_chat` database. A restart check on a temporary PostgreSQL instance confirmed that a new account could still log in and its message remained in chat history. Running schema setup twice preserved a single copy of each sample message.

## Security rules used in this starter

- Validate every input on the **backend**, even if the frontend already checked it.
- Use `textContent`, never `innerHTML`, for user content (prevents XSS).
- Use parameterized queries (`$1, $2`) for SQL (prevents SQL injection).
- Keep database credentials and deployment secrets in `.env`.
- Send generic error messages to the client; log details on the server.
