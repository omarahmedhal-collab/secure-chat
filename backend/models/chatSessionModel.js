const db = require("../db/db");

async function createChatSession(userId, wrappedKey) {
  const result = await db.query(
    "INSERT INTO chat_sessions (user_id, wrapped_key) VALUES ($1, $2) RETURNING id",
    [userId, wrappedKey]
  );
  return result.rows[0].id;
}

async function endChatSession(sessionId) {
  await db.query(
    "UPDATE chat_sessions SET ended_at = COALESCE(ended_at, NOW()) WHERE id = $1",
    [sessionId]
  );
}

module.exports = { createChatSession, endChatSession };
