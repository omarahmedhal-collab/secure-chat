const test = require("node:test");
const assert = require("node:assert/strict");
const { hasPermission, requireLogin, requirePermission } = require("../backend/middleware/auth");
const userModel = require("../backend/models/userModel");

const USER = ["read_messages", "send_message"];
const MODERATOR = [...USER, "delete_any_message"];
const ADMIN = [...MODERATOR, "manage_users"];

test("all three roles can read and send", () => {
  for (const role of [USER, MODERATOR, ADMIN]) {
    assert.equal(hasPermission(role, "read_messages"), true);
    assert.equal(hasPermission(role, "send_message"), true);
  }
});
test("moderator can delete but cannot manage users", () => {
  assert.equal(hasPermission(MODERATOR, "delete_any_message"), true);
  assert.equal(hasPermission(MODERATOR, "manage_users"), false);
});
test("normal user cannot delete or manage users", () => {
  assert.equal(hasPermission(USER, "delete_any_message"), false);
  assert.equal(hasPermission(USER, "manage_users"), false);
});
test("admin can manage users", () => assert.equal(hasPermission(ADMIN, "manage_users"), true));
test("missing, empty and malformed permission lists fail closed", () => {
  for (const permissions of [undefined, null, [], "manage_users", {}, 123]) {
    assert.equal(hasPermission(permissions, "manage_users"), false);
  }
});
test("permission names match exactly", () => {
  assert.equal(hasPermission(ADMIN, "MANAGE_USERS"), false);
  assert.equal(hasPermission(ADMIN, "manage_user"), false);
});

function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}
test("requireLogin refuses a missing session", () => {
  const res = response();
  requireLogin({}, res, () => assert.fail("must not continue"));
  assert.equal(res.statusCode, 401);
});
test("RBAC reloads database permissions and rejects a forged session role", async (t) => {
  let permissions = ["manage_users"];
  let reads = 0;
  t.mock.method(userModel, "getUserPermissions", async (id) => {
    assert.equal(id, 7);
    reads += 1;
    return permissions;
  });
  const req = { session: { user: { id: 7, role: "admin", permissions: ADMIN } } };
  const guard = requirePermission("manage_users");
  let nextCalls = 0;
  await guard(req, response(), () => { nextCalls += 1; });
  permissions = USER;
  const denied = response();
  await guard(req, denied, () => { nextCalls += 1; });
  assert.equal(denied.statusCode, 403);
  assert.equal(nextCalls, 1);
  assert.equal(reads, 2);
});
test("database failure reaches error handler without authorizing the request", async (t) => {
  const failure = new Error("database unavailable");
  t.mock.method(userModel, "getUserPermissions", async () => { throw failure; });
  let received;
  await requirePermission("manage_users")({ session: { user: { id: 1 } } }, response(), (err) => { received = err; });
  assert.equal(received, failure);
});
