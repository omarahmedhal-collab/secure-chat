/*
 * routes/messages.js
 * ------------------------------------------------------------
 * GIVEN: the chat endpoints, now using the DATABASE, LOGIN SESSIONS, RBAC
 * and ENCRYPTION. Read this file carefully: it shows how all the parts of
 * Milestone 3 work together. It depends on functions that YOU write:
 *
 *   models/messageModel.js      saveMessage, getMessages, deleteMessage
 *   models/chatSessionModel.js  createChatSession
 *   utils/crypto.js             generateSessionKey, wrapKey, unwrapKey,
 *                               encryptText, decryptText
 *   middleware/auth.js          requirePermission
 *
 * Until those are written, these endpoints answer 501 Not Implemented.
 *
 *   GET    /api/messages?after=0&limit=50   read history   (read_messages)
 *   POST   /api/messages                     send message   (send_message)
 *   DELETE /api/messages/:id                 delete message (delete_any_message)
 *
 * Changes from Stage 2 (important for your viva):
 *   - The sender now comes from the LOGIN SESSION (req.session.user), not
 *     from the request body. In Stage 2 anyone could send
 *     { "sender": "admin" } and pretend to be admin.
 *   - Messages are encrypted before they are saved, and decrypted only for
 *     users who have the read_messages permission.
 */

const express = require("express");
const router = express.Router();

const { requireLogin, requirePermission } = require("../middleware/auth");
const messageModel = require("../models/messageModel");
const chatSessionModel = require("../models/chatSessionModel");
const {
  generateSessionKey,
  wrapKey,
  unwrapKey,
  encryptText,
  decryptText
} = require("../utils/crypto");

const MAX_MESSAGE_LENGTH = 500;
const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

// Small helper: lets async route handlers send their errors to the error
// handler in server.js (Express 4 does not do this by itself).
const wrap = (fn) => (req, res, next) => fn(req, res, next).catch(next);

/*
 * Get the current chat session of this login, or start a new one.
 * A NEW one-time key is created for every new chat session. Only the
 * WRAPPED key is saved (in the database and in the login session).
 */
async function getOrCreateChatSession(req) {
  if (req.session.chatSessionId && req.session.wrappedKey) {
    return {
      id: req.session.chatSessionId,
      key: unwrapKey(req.session.wrappedKey)
    };
  }

  const key = generateSessionKey();           // new random 32-byte key
  const wrappedKey = wrapKey(key);            // encrypted with MASTER_KEY
  const id = await chatSessionModel.createChatSession(req.session.user.id, wrappedKey);

  req.session.chatSessionId = id;
  req.session.wrappedKey = wrappedKey;
  return { id, key };
}

/* ------------------------------------------------------------------
 * GET /api/messages?after=0&limit=50
 * Returns messages with id > after (oldest first). The chat page calls this
 * every few seconds with the id of the last message it has, so it only
 * downloads NEW messages ("polling").
 *
 * 200 -> { count, messages: [ { id, sender, text, sentAt } ] }
 * 400 -> invalid after/limit     401 -> not logged in     403 -> no permission
 * ------------------------------------------------------------------ */
router.get(
  "/",
  requireLogin,
  requirePermission("read_messages"),
  wrap(async (req, res) => {
    const afterId = req.query.after === undefined ? 0 : Number(req.query.after);
    const limit = req.query.limit === undefined ? DEFAULT_LIMIT : Number(req.query.limit);

    if (!Number.isInteger(afterId) || afterId < 0) {
      return res.status(400).json({ error: "after must be a whole number, 0 or more" });
    }
    if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
      return res.status(400).json({ error: `limit must be between 1 and ${MAX_LIMIT}` });
    }

    const rows = await messageModel.getMessages({ afterId, limit });

    // Many messages share the same chat session key, so unwrap each key once.
    const keyCache = new Map();

    const messages = rows.map((row) => {
      let text;
      try {
        if (!keyCache.has(row.wrappedKey)) {
          keyCache.set(row.wrappedKey, unwrapKey(row.wrappedKey));
        }
        text = decryptText(row.encryptedText, keyCache.get(row.wrappedKey));
      } catch (err) {
        if (err.status === 501) throw err; // crypto not implemented yet
        // GCM detected a changed message or a wrong key: never show garbage.
        text = null;
      }
      return {
        id: row.id,
        sender: row.sender,
        text,
        tampered: text === null,
        sentAt: row.sentAt
      };
    });

    res.status(200).json({ count: messages.length, messages });
  })
);

/* ------------------------------------------------------------------
 * POST /api/messages      body: { "text": "Hello" }
 * 201 -> { message: { id, sender, text, sentAt } }
 * 400 -> invalid text     401 -> not logged in     403 -> no permission
 * ------------------------------------------------------------------ */
router.post(
  "/",
  requireLogin,
  requirePermission("send_message"),
  wrap(async (req, res) => {
    const { text } = req.body || {};

    if (typeof text !== "string" || text.trim() === "") {
      return res.status(400).json({ error: "text is required" });
    }
    if (text.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({ error: `text must be at most ${MAX_MESSAGE_LENGTH} characters` });
    }

    const user = req.session.user;                  // WHO is sending: from the session
    const chatSession = await getOrCreateChatSession(req);
    const encryptedText = encryptText(text.trim(), chatSession.key);

    const saved = await messageModel.saveMessage({
      chatSessionId: chatSession.id,
      senderId: user.id,
      encryptedText
    });

    res.status(201).json({
      message: { id: saved.id, sender: user.username, text: text.trim(), sentAt: saved.sentAt }
    });
  })
);

/* ------------------------------------------------------------------
 * DELETE /api/messages/:id     (moderators and admins only)
 *   1. Check that req.params.id is a positive whole number, else 400.
 *   2. Call messageModel.deleteMessage(id).
 *   3. 404 { error: "message not found" } if nothing was deleted.
 *   4. 200 { deleted: id } on success.
 *   The middleware is already in place: only roles with the
 *   delete_any_message permission get past requirePermission.
 * ------------------------------------------------------------------ */
router.delete(
  "/:id",
  requireLogin,
  requirePermission("delete_any_message"),
  wrap(async (req, res) => {
    const id = Number(req.params.id);
    if (!/^[1-9]\d*$/.test(req.params.id) || !Number.isSafeInteger(id) || id > 2147483647) {
      return res.status(400).json({ error: "id must be a positive whole number" });
    }
    if (!await messageModel.deleteMessage(id)) {
      return res.status(404).json({ error: "message not found" });
    }
    res.status(200).json({ deleted: id });
  })
);

module.exports = router;
module.exports.getOrCreateChatSession = getOrCreateChatSession;
