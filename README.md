# Secure Chat

KH4021SCN Introduction to Programming. Web component of the secure chat application.

## Run it

You need Node.js 18 or newer and a running PostgreSQL server. Create a `.env` file next to `package.json` with your PostgreSQL credentials:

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

Open http://localhost:3000 in your browser. Create an account on the signup page, then log in with the same credentials. PostgreSQL stores accounts and messages across server restarts.

Use `npm run dev` to restart the server automatically when you edit backend files.

## Project files

- [backend/server.js](backend/server.js): Express server, frontend files, and API routes.
- [backend/routes/auth.js](backend/routes/auth.js): signup, login, user list, and password strength.
- [backend/routes/messages.js](backend/routes/messages.js): chat history and message posting.
- [backend/db/db.js](backend/db/db.js): PostgreSQL connection pool.
- [backend/db/schema.sql](backend/db/schema.sql): users, messages, and their foreign key relationship.
- [backend/db/setup.js](backend/db/setup.js): database and schema setup command.
- [frontend/](frontend/): HTML pages, shared styles, and browser scripts.

## Database setup

`npm run db:setup` applies the schema and creates the configured database if it is missing and the database account has permission to create it. It also removes the old account role column from existing databases while keeping accounts and messages.

In pgAdmin, you can also create `secure_chat` and run [schema.sql](backend/db/schema.sql) in its Query Tool. An existing database can be reused if it has this schema. The app checks the database connection at startup.

## API

| Method | URL | Purpose |
|---|---|---|
| POST | `/api/auth/signup` | Create an account with `{ "username": "your_username", "password": "your_password" }`. |
| POST | `/api/auth/login` | Sign in with a username and password. |
| POST | `/api/auth/password-strength` | Check a password with `{ "password": "your_password" }`. |
| GET | `/api/auth/users` | List usernames. |
| GET | `/api/messages` | Get chat history; optionally use `?limit=20`. |
| POST | `/api/messages` | Send `{ "sender": "your_username", "text": "Hello" }`. |

Usernames contain 3-20 ASCII letters, digits, or underscores. The server trims surrounding spaces and stores usernames in lowercase. Passwords must contain 8-128 characters and meet at least two of these four checks: an uppercase letter, a lowercase letter, a digit, and a supported special character. The browser's strength meter uses the same rules as the server.

The server hashes passwords with scrypt and a random salt. The chat page saves the username in localStorage, and logout clears it. Message posting uses the sender supplied in the request body.

## Dependencies and configuration

Install dependencies with `npm install`. Commit `package.json` and `package-lock.json` so another computer can install them too. Git ignores `node_modules/`, `.env`, and log files.

Keep database credentials in `.env`. The backend validates inputs, uses parameterized SQL, and returns generic errors. The frontend uses `textContent` to display user content.
