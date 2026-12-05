const db = require("../db/db");

async function saveMessage({ chatSessionId, senderId, encryptedText }) {
  const result = await db.query(
    `INSERT INTO messages (chat_session_id, sender_id, encrypted_text)
     VALUES ($1, $2, $3) RETURNING id, sent_at AS "sentAt"`,
    [chatSessionId, senderId, encryptedText]
  );
  return result.rows[0];
}

async function getMessages({ afterId, limit }) {
  const result = await db.query(
    `SELECT m.id, m.sent_at AS "sentAt", u.username AS sender,
            m.encrypted_text AS "encryptedText", cs.wrapped_key AS "wrappedKey"
     FROM messages m JOIN users u ON u.id = m.sender_id
     JOIN chat_sessions cs ON cs.id = m.chat_session_id
     WHERE m.id > $1 ORDER BY m.id ASC LIMIT $2`, [afterId, limit]
  );
  return result.rows;
}

// Hard deletion: a repeated DELETE reports that the row no longer exists.
async function deleteMessage(messageId) {
  const result = await db.query("DELETE FROM messages WHERE id = $1", [messageId]);
  return result.rowCount > 0;
}

module.exports = { saveMessage, getMessages, deleteMessage };
