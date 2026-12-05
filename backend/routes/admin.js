const express = require("express");
const { requireLogin, requirePermission } = require("../middleware/auth");
const userModel = require("../models/userModel");
const router = express.Router();
const ROLES = ["user", "moderator", "admin"];
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

router.use(requireLogin, requirePermission("manage_users"));

router.get("/users", wrap(async (req, res) => {
  res.status(200).json({ users: await userModel.listUsers() });
}));

router.patch("/users/:id/role", wrap(async (req, res) => {
  const id = Number(req.params.id);
  const { role } = req.body || {};
  if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(id) || id > 2147483647) {
    return res.status(400).json({ error: "id must be a positive whole number" });
  }
  if (!ROLES.includes(role)) return res.status(400).json({ error: "unknown role" });
  if (req.session.user.id === id) return res.status(400).json({ error: "you cannot change your own role" });
  const user = await userModel.updateUserRole(id, role);
  if (!user) return res.status(404).json({ error: "user not found" });
  res.status(200).json({ user });
}));

module.exports = router;
