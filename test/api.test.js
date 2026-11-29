require("dotenv").config({ quiet: true });

const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { readFile } = require("node:fs/promises");
const path = require("node:path");
const { after, before, test } = require("node:test");
const { Client, escapeIdentifier } = require("pg");
const app = require("../backend/server");
const db = require("../backend/db/db");
const { checkPasswordStrength } = require("../frontend/js/passwordStrength.js");

const schema = `secure_chat_test_${randomBytes(8).toString("hex")}`;
const schemaIdentifier = escapeIdentifier(schema);
let setupClient;
let createdSchema = false;
let server;
let baseUrl;

before(async () => {
  setupClient = new Client(db.connectionConfig);
  await setupClient.connect();
  // Bootstrap a fresh schema so tests cannot change the application's tables.
  await setupClient.query(`CREATE SCHEMA ${schemaIdentifier}`);
  createdSchema = true;
  await setupClient.query("SELECT set_config('search_path', $1, false)", [schema]);
  for (const file of ["schema.sql", "seed.test.sql"]) {
    await setupClient.query(await readFile(path.join(__dirname, "../backend/db", file), "utf8"));
  }
  process.env.PGOPTIONS = `-c search_path=${schema}`;
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  try {
    if (server?.listening) {
      const closed = once(server, "close");
      server.close();
      server.closeIdleConnections();
      await closed;
    }
    await db.end();
    if (createdSchema) await setupClient.query(`DROP SCHEMA ${schemaIdentifier} CASCADE`);
  } finally {
    await setupClient?.end();
  }
});

async function post(path, body) {
  const response = await fetch(baseUrl + path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
  return { status: response.status, data: await response.json() };
}

test("serves login, signup and chat through the app", async () => {
  for (const page of ["/", "/signup.html", "/chat.html"]) {
    const response = await fetch(baseUrl + page);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /<!DOCTYPE html>/i);
  }
});

test("password-strength returns the same result as the shared checker", async () => {
  for (const password of ["", "password", "RiverTrail", "River!42", "a".repeat(129)]) {
    const result = await post("/api/auth/password-strength", { password });
    assert.deepEqual(result, { status: 200, data: checkPasswordStrength(password) });
  }
});

test("password-strength rejects missing and non-string passwords", async () => {
  for (const body of [{}, { password: 123 }]) {
    const result = await post("/api/auth/password-strength", body);
    assert.equal(result.status, 400);
  }
});

test("signup returns public account fields and enables login and chat", async () => {
  const password = " River!42 ";
  const signup = await post("/api/auth/signup", {
    username: " River_User ",
    password
  });
  assert.equal(signup.status, 201);
  assert.ok(Number.isInteger(signup.data.id));
  assert.deepEqual(signup.data, { id: signup.data.id, username: "river_user" });

  const { rows: [stored] } = await setupClient.query(
    "SELECT octet_length(password_salt) AS salt_bytes, octet_length(password_hash) AS hash_bytes FROM users WHERE id = $1",
    [signup.data.id]
  );
  assert.deepEqual(stored, { salt_bytes: 16, hash_bytes: 64 });

  const login = await post("/api/auth/login", { username: "RIVER_USER", password });
  assert.deepEqual(login, { status: 200, data: { username: "river_user" } });

  const trimmedPassword = await post("/api/auth/login", { username: "river_user", password: password.trim() });
  assert.deepEqual(trimmedPassword, { status: 401, data: { error: "invalid username or password" } });

  const sent = await post("/api/messages", { sender: "river_user", text: "Hello from a new account" });
  assert.equal(sent.status, 201);
  assert.equal(sent.data.message.sender, "river_user");
  assert.equal(sent.data.message.text, "Hello from a new account");

  const response = await fetch(baseUrl + "/api/messages?limit=1");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { count: 1, messages: [sent.data.message] });
});

test("the roster lists only usernames from PostgreSQL", async () => {
  const signup = await post("/api/auth/signup", { username: "roster_user", password: "River!42" });
  assert.equal(signup.status, 201);
  const response = await fetch(baseUrl + "/api/auth/users");
  assert.equal(response.status, 200);
  const { users } = await response.json();
  assert.deepEqual(users.find(({ username }) => username === "sara"), { username: "sara" });
  assert.deepEqual(users.find(({ username }) => username === "roster_user"), { username: "roster_user" });
  for (const user of users) {
    assert.deepEqual(Object.keys(user), ["username"]);
  }
});

test("schema updates remove legacy roles and preserve accounts and messages", async () => {
  const users = await setupClient.query("SELECT * FROM users ORDER BY id");
  const messages = await setupClient.query("SELECT * FROM messages ORDER BY id");
  await setupClient.query("ALTER TABLE users ADD COLUMN role text NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'moderator', 'admin'))");

  const sql = await readFile(path.join(__dirname, "../backend/db/schema.sql"), "utf8");
  await setupClient.query(sql);
  await setupClient.query(sql);

  const updatedUsers = await setupClient.query("SELECT * FROM users ORDER BY id");
  const updatedMessages = await setupClient.query("SELECT * FROM messages ORDER BY id");
  assert.deepEqual(updatedUsers.rows, users.rows);
  assert.deepEqual(updatedMessages.rows, messages.rows);
});

test("chat returns the most recent messages in chronological order", async () => {
  const all = await fetch(baseUrl + "/api/messages");
  const { count, messages } = await all.json();
  assert.equal(count, messages.length);
  const ordered = [...messages].sort((a, b) => Date.parse(a.sent_at) - Date.parse(b.sent_at) || a.id - b.id);
  assert.deepEqual(messages, ordered);

  const recent = await fetch(baseUrl + "/api/messages?limit=2");
  assert.deepEqual(await recent.json(), { count: 2, messages: messages.slice(-2) });
});

test("signup accepts a medium password", async () => {
  const result = await post("/api/auth/signup", { username: "medium_user", password: "RiverTrail" });
  assert.equal(result.status, 201);
});

test("signup rejects invalid usernames, weak passwords and non-string passwords", async () => {
  const results = await Promise.all([
    post("/api/auth/signup", { username: "ab", password: "River!42" }),
    post("/api/auth/signup", { username: "with-hyphen", password: "River!42" }),
    post("/api/auth/signup", { username: "invalid_pass", password: 123 }),
    post("/api/auth/signup", { username: "short_pass", password: "Aa1!" }),
    post("/api/auth/signup", { username: "long_pass", password: "River!42" + "a".repeat(128) })
  ]);
  for (const result of results) assert.equal(result.status, 400);
  assert.deepEqual(results[3].data.feedback, ["Use at least 8 characters"]);
  assert.deepEqual(results[4].data.feedback, ["Use at most 128 characters"]);
});

test("signup rejects an existing and a concurrently claimed username", async () => {
  const password = "River!42";
  const existing = await post("/api/auth/signup", { username: "OMAR", password });
  assert.equal(existing.status, 409);

  const concurrent = await Promise.all([
    post("/api/auth/signup", { username: "race_user", password }),
    post("/api/auth/signup", { username: "RACE_USER", password })
  ]);
  assert.deepEqual(concurrent.map((result) => result.status).sort(), [201, 409]);
});

test("login returns the same 401 for wrong passwords, unknown users and invalid fields", async () => {
  await post("/api/auth/signup", { username: "login_user", password: "River!42" });
  for (const body of [
    { username: "login_user", password: "Wrong!42" },
    { username: "unknown_user", password: "River!42" },
    { username: "omar", password: "River!42" },
    { username: "login_user", password: 123 },
    {}
  ]) {
    const result = await post("/api/auth/login", body);
    assert.deepEqual(result, { status: 401, data: { error: "invalid username or password" } });
  }
});

test("the server rejects malformed or oversized JSON without exposing the body", async () => {
  for (const [body, status] of [["{", 400], [JSON.stringify({ password: "x".repeat(11_000) }), 413]]) {
    const response = await fetch(baseUrl + "/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body
    });
    assert.equal(response.status, status);
    assert.equal(typeof (await response.json()).error, "string");
  }
});

test("chat rejects invalid limits, empty messages and unknown senders", async () => {
  const invalidLimit = await fetch(baseUrl + "/api/messages?limit=0");
  assert.equal(invalidLimit.status, 400);
  await invalidLimit.json();

  const emptyText = await post("/api/messages", { sender: "omar", text: " " });
  assert.equal(emptyText.status, 400);

  const unknownSender = await post("/api/messages", { sender: "unknown_user", text: "Hello" });
  assert.equal(unknownSender.status, 404);
});
