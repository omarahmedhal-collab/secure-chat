const crypto = require("node:crypto");
const ALGORITHM = "aes-256-gcm";

function getMasterKey() {
  const hex = process.env.MASTER_KEY || "";
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) {
    throw new Error("MASTER_KEY in .env must be exactly 64 hex characters");
  }
  return Buffer.from(hex, "hex");
}

function checkKey(key) {
  if (!Buffer.isBuffer(key) || key.length !== 32) throw new Error("key must be a 32-byte Buffer");
}

function generateSessionKey() {
  return crypto.randomBytes(32);
}

function encryptText(plainText, key) {
  checkKey(key);
  if (typeof plainText !== "string") throw new Error("text must be a string");
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);
  const ciphertext = Buffer.concat([cipher.update(plainText, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), ciphertext].map((part) => part.toString("hex")).join(":");
}

function decryptText(packed, key) {
  checkKey(key);
  // Buffer.from(hex) truncates invalid hex, so validate the complete format first.
  if (typeof packed !== "string" || !/^[0-9a-f]{24}:[0-9a-f]{32}:(?:[0-9a-f]{2})*$/i.test(packed)) {
    throw new Error("invalid encrypted value");
  }
  const [iv, tag, ciphertext] = packed.split(":").map((part) => Buffer.from(part, "hex"));
  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  // final() authenticates the ciphertext. Never hide authentication failures.
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
}

function wrapKey(sessionKey) {
  checkKey(sessionKey);
  return encryptText(sessionKey.toString("hex"), getMasterKey());
}

function unwrapKey(wrappedKey) {
  const hex = decryptText(wrappedKey, getMasterKey());
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error("invalid wrapped session key");
  return Buffer.from(hex, "hex");
}

module.exports = { getMasterKey, generateSessionKey, encryptText, decryptText, wrapKey, unwrapKey };
