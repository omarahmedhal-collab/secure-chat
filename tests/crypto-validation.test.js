const test = require("node:test");
const assert = require("node:assert/strict");
const { generateSessionKey, encryptText, decryptText, wrapKey, unwrapKey, getMasterKey } = require("../backend/utils/crypto");
process.env.MASTER_KEY = "1".repeat(64);

test("empty text still has an authenticated round trip", () => {
  const key = generateSessionKey();
  assert.equal(decryptText(encryptText("", key), key), "");
});
test("truncated tags, odd ciphertext and malformed hex are rejected", () => {
  const key = generateSessionKey();
  const [iv, tag, ct] = encryptText("secret", key).split(":");
  for (const packed of [null, "bad", iv + ":" + tag.slice(0, 8) + ":" + ct,
    iv + ":" + tag + ":" + ct + "0", iv + ":" + tag + ":" + ct + "zz"]) {
    assert.throws(() => decryptText(packed, key));
  }
});
test("invalid master key fails closed", () => {
  const saved = process.env.MASTER_KEY;
  try {
    for (const value of ["", "z".repeat(64), "0".repeat(63)]) {
      process.env.MASTER_KEY = value;
      assert.throws(getMasterKey);
    }
  } finally { process.env.MASTER_KEY = saved; }
});
test("session keys have exactly 32 bytes when wrapped and unwrapped", () => {
  assert.throws(() => wrapKey(Buffer.alloc(16)));
  assert.throws(() => unwrapKey(encryptText("00", getMasterKey())));
});
