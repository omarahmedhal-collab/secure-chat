const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const { promisify } = require("node:util");
const express = require("express");
const db = require("../db/db");
const { checkPasswordStrength, maxPasswordLength } = require("../../frontend/js/passwordStrength.js");

const router = express.Router();
const hashPassword = promisify(scrypt);
const usernamePattern = /^[A-Za-z0-9_]{3,20}$/;
const hashLength = 64;
const dummyCredentials = { salt: randomBytes(16), hash: Buffer.alloc(hashLength) };

function normalizeUsername(username) {
  if (typeof username !== "string") {
    return "";
  }

  username = username.trim();
  if (!usernamePattern.test(username)) {
    return "";
  }

  return username.toLowerCase();
}

router.post("/password-strength", (req, res) => {
  const { password } = req.body || {};
  if (typeof password !== "string") {
    return res.status(400).json({ error: "password must be a string" });
  }

  res.json(checkPasswordStrength(password));
});

router.get("/users", async (req, res, next) => {
  try {
    const result = await db.query("SELECT username FROM users ORDER BY username");
    res.json({ users: result.rows });
  } catch (error) {
    next(error);
  }
});

router.post("/signup", async (req, res, next) => {
  const body = req.body || {};
  const username = normalizeUsername(body.username);
  const password = body.password;
  if (!username) {
    return res.status(400).json({ error: "Use 3-20 letters, numbers, or underscores for your username" });
  }
  if (typeof password !== "string") {
    return res.status(400).json({ error: "password must be a string" });
  }

  const result = checkPasswordStrength(password);
  if (result.strength === "weak") {
    return res.status(400).json({ error: "Choose a stronger password", feedback: result.feedback });
  }

  try {
    const salt = randomBytes(16);
    const hash = await hashPassword(password, salt, hashLength);

    const saved = await db.query(
      `INSERT INTO users (username, password_salt, password_hash)
       VALUES ($1, $2, $3)
       ON CONFLICT (username) DO NOTHING
       RETURNING id, username`,
      [username, salt, hash]
    );
    const user = saved.rows[0];
    if (!user) {
      return res.status(409).json({ error: "Username is already taken" });
    }
    res.status(201).json(user);
  } catch (error) {
    next(error);
  }
});

router.post("/login", async (req, res, next) => {
  const body = req.body || {};
  const username = normalizeUsername(body.username);
  const password = body.password;
  const invalidLogin = { error: "invalid username or password" };
  if (!username || typeof password !== "string" || !password.trim()) {
    return res.status(401).json(invalidLogin);
  }
  if (Array.from(password).length > maxPasswordLength) {
    return res.status(401).json(invalidLogin);
  }

  try {
    const result = await db.query(
      `SELECT username, password_salt AS salt, password_hash AS hash
       FROM users WHERE username = $1`,
      [username]
    );
    const user = result.rows[0];

    // Hash unknown users too, so login timing does not reveal existing accounts.
    let credentials = dummyCredentials;
    if (user && user.hash) {
      credentials = user;
    }
    const candidate = await hashPassword(password, credentials.salt, hashLength);
    const matches = timingSafeEqual(candidate, credentials.hash);
    if (!matches || !user || !user.hash) {
      return res.status(401).json(invalidLogin);
    }

    res.json({ username: user.username });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
