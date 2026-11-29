const express = require("express");
const db = require("../db/db");

const router = express.Router();
const MAX_MESSAGE_LENGTH = 500;

router.get("/", async (req, res, next) => {
  // A null SQL limit returns all messages.
  let limit = null;
  if (req.query.limit !== undefined) {
    const requestedLimit = Number(req.query.limit);
    if (!Number.isInteger(requestedLimit) || requestedLimit <= 0) {
      return res.status(400).json({ error: "limit must be a positive whole number" });
    }
    limit = Math.min(requestedLimit, Number.MAX_SAFE_INTEGER);
  }

  try {
    const result = await db.query(
      `SELECT messages.id, users.username AS sender, messages.text, messages.sent_at
       FROM messages
       JOIN users ON users.id = messages.sender_id
       ORDER BY messages.sent_at DESC, messages.id DESC
       LIMIT $1`,
      [limit]
    );
    // The query finds the newest messages; display them oldest first.
    const messages = result.rows.reverse();
    res.json({ count: messages.length, messages });
  } catch (error) {
    next(error);
  }
});

router.post("/", async (req, res, next) => {
  const { sender, text } = req.body || {};
  if (typeof sender !== "string" || sender.trim() === "") {
    return res.status(400).json({ error: "sender is required" });
  }
  if (typeof text !== "string" || text.trim() === "") {
    return res.status(400).json({ error: "text is required" });
  }
  if (text.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ error: `text must be at most ${MAX_MESSAGE_LENGTH} characters` });
  }
  if (text.includes("\0")) {
    return res.status(400).json({ error: "text cannot contain a null character" });
  }
  if (sender.includes("\0")) {
    return res.status(404).json({ error: "unknown sender" });
  }

  try {
    const users = await db.query(
      "SELECT id, username FROM users WHERE username = $1",
      [sender.trim()]
    );
    const user = users.rows[0];
    if (!user) {
      return res.status(404).json({ error: "unknown sender" });
    }

    const result = await db.query(
      `INSERT INTO messages (sender_id, text) VALUES ($1, $2)
       RETURNING id, text, sent_at`,
      [user.id, text.trim()]
    );
    const message = result.rows[0];
    message.sender = user.username;
    res.status(201).json({ message });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
