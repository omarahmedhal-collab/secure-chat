// Generate secrets once. Never print or replace an existing master key.
const fs = require("node:fs");
const path = require("node:path");
const { randomBytes } = require("node:crypto");
const target = path.join(__dirname, "..", ".env");
if (fs.existsSync(target)) {
  console.log(".env already exists; keeping its secrets unchanged.");
} else {
  fs.writeFileSync(target, [
    "PORT=3000", "DB_HOST=localhost", "DB_PORT=5432", "DB_NAME=secure_chat_m3",
    "DB_USER=postgres", "DB_PASSWORD=replace_with_your_postgresql_password",
    "SESSION_SECRET=" + randomBytes(32).toString("hex"),
    "MASTER_KEY=" + randomBytes(32).toString("hex"),
    "SOCKET_HOST=127.0.0.1", "SOCKET_PORT=5000", ""
  ].join("\n"), { flag: "wx", mode: 0o600 });
  console.log("Created .env with random secrets. Set your PostgreSQL connection values before starting.");
}
