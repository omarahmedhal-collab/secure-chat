const db = require("../db/db");

async function findUserByUsername(username) {
  const result = await db.query(
    `SELECT u.id, u.username, u.password_hash AS "passwordHash", r.name AS role
     FROM users u JOIN roles r ON r.id = u.role_id WHERE u.username = $1`, [username]
  );
  return result.rows[0] || null;
}

async function createUser(username, passwordHash) {
  const result = await db.query(
    `INSERT INTO users (username, password_hash, role_id)
     VALUES ($1, $2, (SELECT id FROM roles WHERE name = 'user'))
     RETURNING id, username, 'user'::text AS role`, [username, passwordHash]
  );
  return result.rows[0];
}

async function getUserPermissions(userId) {
  const result = await db.query(
    `SELECT p.name FROM users u
     JOIN role_permissions rp ON rp.role_id = u.role_id
     JOIN permissions p ON p.id = rp.permission_id
     WHERE u.id = $1 ORDER BY p.name`, [userId]
  );
  return result.rows.map((row) => row.name);
}

async function listUsers() {
  const result = await db.query(
    `SELECT u.id, u.username, r.name AS role, u.created_at AS "createdAt"
     FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.username`, []
  );
  return result.rows;
}

async function updateUserRole(userId, roleName) {
  const result = await db.query(
    `UPDATE users u SET role_id = r.id FROM roles r
     WHERE u.id = $1 AND r.name = $2
     RETURNING u.id, u.username, r.name AS role`, [userId, roleName]
  );
  return result.rows[0] || null;
}

module.exports = { findUserByUsername, createUser, getUserPermissions, listUsers, updateUserRole };
