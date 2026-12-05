const express = require("express");
const bcrypt = require("bcrypt");
const { randomBytes } = require("node:crypto");
const userModel = require("../models/userModel");
const chatSessionModel = require("../models/chatSessionModel");
const { requireLogin } = require("../middleware/auth");
const { checkPasswordStrength, maxPasswordBytes } = require("../utils/passwordStrength");

const router = express.Router();
const BCRYPT_COST = 12;
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);
// Unknown usernames still do a bcrypt comparison instead of returning immediately.
const dummyHash = bcrypt.hash(randomBytes(32).toString("hex"), BCRYPT_COST);

function normalizeUsername(value) {
  return typeof value === "string" && /^[A-Za-z0-9_]{3,20}$/.test(value.trim())
    ? value.trim().toLowerCase() : "";
}

router.post("/password-strength", (req, res) => {
  const { password } = req.body || {};
  if (typeof password !== "string") return res.status(400).json({ error: "password must be a string" });
  res.json(checkPasswordStrength(password));
});

router.post("/signup", wrap(async (req, res) => {
  const { password } = req.body || {};
  const username = normalizeUsername(req.body?.username);
  if (!username) return res.status(400).json({ error: "Use 3-20 letters, numbers, or underscores for your username" });
  if (typeof password !== "string") return res.status(400).json({ error: "password must be a string" });
  const strength = checkPasswordStrength(password);
  if (strength.strength === "weak") {
    return res.status(400).json({ error: "Choose a stronger password", feedback: strength.feedback });
  }
  if (await userModel.findUserByUsername(username)) return res.status(409).json({ error: "Username is already taken" });
  const hash = await bcrypt.hash(password, BCRYPT_COST);
  try {
    const user = await userModel.createUser(username, hash);
    res.status(201).json(user);
  } catch (err) {
    // The UNIQUE constraint also handles two simultaneous signups.
    if (err.code === "23505") return res.status(409).json({ error: "Username is already taken" });
    throw err;
  }
}));

router.post("/login", wrap(async (req, res, next) => {
  const { password } = req.body || {};
  const username = normalizeUsername(req.body?.username);
  if (!username || typeof password !== "string" || !password.trim() || Buffer.byteLength(password, "utf8") > maxPasswordBytes) {
    return res.status(400).json({ error: "Enter a valid username and password (at most 72 UTF-8 bytes)" });
  }
  const user = await userModel.findUserByUsername(username);
  const matches = await bcrypt.compare(password, user ? user.passwordHash : await dummyHash);
  if (!user || !matches) return res.status(401).json({ error: "invalid username or password" });
  if (req.session.chatSessionId) await chatSessionModel.endChatSession(req.session.chatSessionId);
  req.session.regenerate((err) => {
    if (err) return next(err);
    const { id, username, role } = user;
    req.session.user = { id, username, role };
    res.status(200).json({ id, username, role });
  });
}));

// Given logout and who-am-I flows.
router.post("/logout", requireLogin, wrap(async (req, res) => {
  if (req.session.chatSessionId) await chatSessionModel.endChatSession(req.session.chatSessionId);
  req.session.destroy(() => {
    res.clearCookie("sid");
    res.status(200).json({ message: "logged out" });
  });
}));

router.get("/me", requireLogin, wrap(async (req, res) => {
  const user = req.session.user;
  const permissions = await userModel.getUserPermissions(user.id);
  res.status(200).json({ ...user, permissions });
}));

module.exports = router;
