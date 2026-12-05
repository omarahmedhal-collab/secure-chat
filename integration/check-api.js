// Opt-in real PostgreSQL + HTTPS tests; never run these against an application database.
const test = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const https = require("node:https");
const path = require("node:path");
const { randomBytes } = require("node:crypto");

test("real PostgreSQL, HTTPS and socket integration", { skip: process.env.RUN_INTEGRATION !== "1", timeout: 60000 }, async (t) => {
  assert.match(process.env.DB_NAME || "", /_test$/, "use a disposable database ending in _test");
  const root = path.join(__dirname, "..");
  const db = require("../backend/db/db");
  const port = 3303;
  const masterKey = process.env.MASTER_KEY || randomBytes(32).toString("hex");
  const env = { ...process.env, MASTER_KEY: masterKey, SESSION_SECRET: randomBytes(32).toString("hex"), PORT: String(port) };
  const server = spawn(process.execPath, ["backend/server.js"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  server.stdout.on("data", (chunk) => { output += chunk; });
  server.stderr.on("data", (chunk) => { output += chunk; });
  t.after(async () => { server.kill(); await db.pool.end(); });
  const ca = fs.readFileSync(path.join(root, "certs/cert.pem"));
  function request(route, method = "GET", body, jar = {}) {
    return new Promise((resolve, reject) => {
      const req = https.request({
        hostname: "localhost", port, path: route, method, ca,
        headers: { "Content-Type": "application/json", ...(jar.cookie ? { Cookie: jar.cookie } : {}) }
      }, (res) => {
        if (res.headers["set-cookie"]) jar.cookie = res.headers["set-cookie"][0].split(";")[0];
        let data = "";
        res.on("data", (chunk) => { data += chunk; });
        res.on("end", () => resolve({ status: res.statusCode, body: JSON.parse(data), headers: res.headers }));
      });
      req.on("error", reject);
      if (body !== undefined) req.write(JSON.stringify(body));
      req.end();
    });
  }
  const deadline = Date.now() + 10000;
  while (!output.includes("Server running")) {
    if (server.exitCode !== null || Date.now() > deadline) throw new Error(output || "server did not start");
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  const prefix = "t" + randomBytes(4).toString("hex");
  const password = "Str0ng!Pass#2026";
  const jars = { user: {}, moderator: {}, admin: {} };
  const users = {};
  await t.test("anonymous protected endpoints return 401", async () => {
    for (const route of ["/api/messages", "/api/admin/users", "/api/auth/me"]) {
      assert.equal((await request(route)).status, 401);
    }
  });
  await t.test("signup validates, hashes at cost 12, normalizes names, and never returns hashes", async () => {
    assert.equal((await request("/api/auth/signup", "POST", { username: "a", password })).status, 400);
    assert.equal((await request("/api/auth/signup", "POST", { username: prefix, password: "abc" })).status, 400);
    assert.equal((await request("/api/auth/password-strength", "POST", { password })).body.strength, "strong");
    for (const role of Object.keys(jars)) {
      const username = prefix + "_" + role;
      const result = await request("/api/auth/signup", "POST", { username: username.toUpperCase(), password, role: "admin" });
      assert.equal(result.status, 201);
      assert.equal(result.body.role, "user", "browser cannot choose its role");
      assert.deepEqual(Object.keys(result.body).sort(), ["id", "role", "username"]);
      users[role] = result.body;
      const stored = (await db.query("SELECT password_hash FROM users WHERE id = $1", [result.body.id])).rows[0].password_hash;
      assert.match(stored, /^\$2b\$12\$/);
      assert.notEqual(stored, password);
    }
    assert.equal((await request("/api/auth/signup", "POST", { username: users.user.username, password })).status, 409);
    const model = require("../backend/models/userModel");
    await model.updateUserRole(users.moderator.id, "moderator");
    await model.updateUserRole(users.admin.id, "admin");
  });
  await t.test("generic login errors and input validation", async () => {
    const unknown = await request("/api/auth/login", "POST", { username: prefix + "_missing", password });
    const wrong = await request("/api/auth/login", "POST", { username: users.user.username, password: "wrong" });
    assert.equal(unknown.status, 401);
    assert.equal(wrong.status, 401);
    assert.deepEqual(unknown.body, wrong.body);
    assert.equal((await request("/api/auth/login", "POST", {})).status, 400);
  });
  await t.test("login regenerates the cookie and sets secure session attributes", async () => {
    for (const role of Object.keys(jars)) {
      const result = await request("/api/auth/login", "POST", { username: users[role].username, password }, jars[role]);
      assert.equal(result.status, 200);
      assert.match(result.headers["set-cookie"][0], /HttpOnly/);
      assert.match(result.headers["set-cookie"][0], /SameSite=Strict/);
      assert.match(result.headers["set-cookie"][0], /Secure/);
    }
    const old = jars.user.cookie;
    assert.equal((await request("/api/auth/login", "POST", { username: users.user.username, password }, jars.user)).status, 200);
    assert.notEqual(jars.user.cookie, old);
    assert.equal((await request("/api/messages", "GET", undefined, { cookie: old })).status, 401);
  });
  let messageId;
  await t.test("messages use authenticated sender, ciphertext, database timestamp and history round trip", async () => {
    const result = await request("/api/messages", "POST", { text: "web-to-socket مرحبا", sender: "forged-admin" }, jars.user);
    assert.equal(result.status, 201);
    messageId = result.body.message.id;
    assert.equal(result.body.message.sender, users.user.username);
    const stored = (await db.query("SELECT encrypted_text, sent_at FROM messages WHERE id = $1", [messageId])).rows[0];
    assert.notEqual(stored.encrypted_text, "web-to-socket مرحبا");
    assert.match(stored.encrypted_text, /^[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/);
    assert.ok(stored.sent_at instanceof Date);
    const history = await request("/api/messages?after=" + (messageId - 1), "GET", undefined, jars.moderator);
    assert.equal(history.body.messages[0].text, "web-to-socket مرحبا");
    assert.equal(history.body.messages[0].tampered, false);
    assert.equal((await request("/api/messages?after=-1", "GET", undefined, jars.user)).status, 400);
    assert.equal((await request("/api/messages?limit=101", "GET", undefined, jars.user)).status, 400);
    assert.equal((await request("/api/messages", "POST", { text: " " }, jars.user)).status, 400);
  });
  await t.test("normal users cannot delete or access admin routes", async () => {
    assert.equal((await request("/api/messages/" + messageId, "DELETE", undefined, jars.user)).status, 403);
    assert.equal((await request("/api/admin/users", "GET", undefined, jars.user)).status, 403);
    assert.equal((await request("/api/admin/users", "GET", undefined, jars.moderator)).status, 403);
  });
  await t.test("admin lists users without hashes and rejects self, invalid role and missing target", async () => {
    const list = await request("/api/admin/users", "GET", undefined, jars.admin);
    assert.equal(list.status, 200);
    assert.ok(list.body.users.every((u) => !("passwordHash" in u) && !("password_hash" in u)));
    assert.equal((await request("/api/admin/users/" + users.admin.id + "/role", "PATCH", { role: "user" }, jars.admin)).status, 400);
    assert.equal((await request("/api/admin/users/" + users.user.id + "/role", "PATCH", { role: "owner" }, jars.admin)).status, 400);
    assert.equal((await request("/api/admin/users/2147483647/role", "PATCH", { role: "user" }, jars.admin)).status, 404);
  });
  await t.test("role changes affect an already logged-in user immediately", async () => {
    const route = "/api/admin/users/" + users.user.id + "/role";
    assert.equal((await request(route, "PATCH", { role: "moderator" }, jars.admin)).status, 200);
    assert.ok((await request("/api/auth/me", "GET", undefined, jars.user)).body.permissions.includes("delete_any_message"));
    assert.equal((await request(route, "PATCH", { role: "user" }, jars.admin)).status, 200);
    assert.equal((await request("/api/messages/" + messageId, "DELETE", undefined, jars.user)).status, 403);
  });
  await t.test("threaded TLS clients share Node messages, keys and permissions", async () => {
    const python = process.env.SOCKET_PYTHON || path.join(root, ".venv", "Scripts", "python.exe");
    const child = spawn(python, ["scripts/run-python.py", "integration/check-socket.py"], {
      cwd: root, env: { ...env, SOCKET_PORT: "55001", TEST_USERNAME: users.user.username,
        TEST_MODERATOR: users.moderator.username, TEST_PASSWORD: password }
    });
    let log = "";
    child.stdout.on("data", (chunk) => { log += chunk; });
    child.stderr.on("data", (chunk) => { log += chunk; });
    const code = await new Promise((resolve, reject) => { child.once("error", reject); child.once("exit", resolve); });
    assert.equal(code, 0, log);
    t.diagnostic(log.trim());
    const history = await request("/api/messages?after=" + messageId, "GET", undefined, jars.user);
    assert.ok(history.body.messages.some((m) => m.text === "socket-to-web مرحبا"), "Node decrypts Python's message");
  });
  await t.test("tampered data returns a warning flag and no plaintext", async () => {
    await db.query("UPDATE messages SET encrypted_text = $1 WHERE id = $2", ["malformed", messageId]);
    const history = await request("/api/messages?after=" + (messageId - 1), "GET", undefined, jars.user);
    assert.equal(history.body.messages[0].tampered, true);
    assert.equal(history.body.messages[0].text, null);
  });
  await t.test("moderator deletion returns 400, 200, then 404", async () => {
    assert.equal((await request("/api/messages/nope", "DELETE", undefined, jars.moderator)).status, 400);
    assert.deepEqual((await request("/api/messages/" + messageId, "DELETE", undefined, jars.moderator)).body, { deleted: messageId });
    assert.equal((await request("/api/messages/" + messageId, "DELETE", undefined, jars.moderator)).status, 404);
  });
  await t.test("logout ends chat session; next login uses a fresh key", async () => {
    const first = (await db.query("SELECT id, wrapped_key FROM chat_sessions WHERE user_id = $1 ORDER BY id LIMIT 1", [users.user.id])).rows[0];
    assert.equal((await request("/api/auth/logout", "POST", {}, jars.user)).status, 200);
    assert.ok((await db.query("SELECT ended_at FROM chat_sessions WHERE id = $1", [first.id])).rows[0].ended_at);
    assert.equal((await request("/api/messages", "GET", undefined, jars.user)).status, 401);
    await request("/api/auth/login", "POST", { username: users.user.username, password }, jars.user);
    await request("/api/messages", "POST", { text: "new login" }, jars.user);
    const latest = (await db.query("SELECT wrapped_key FROM chat_sessions WHERE user_id = $1 ORDER BY id DESC LIMIT 1", [users.user.id])).rows[0];
    process.env.MASTER_KEY = masterKey;
    const { unwrapKey } = require("../backend/utils/crypto");
    assert.notDeepEqual(unwrapKey(first.wrapped_key), unwrapKey(latest.wrapped_key));
    for (const jar of Object.values(jars)) await request("/api/auth/logout", "POST", {}, jar);
  });
});
