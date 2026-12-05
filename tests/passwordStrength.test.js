const test = require("node:test");
const assert = require("node:assert/strict");
const { checkPasswordStrength } = require("../backend/utils/passwordStrength");

test("short password stays weak even if it has all character classes", () => {
  assert.equal(checkPasswordStrength("Ab1!").strength, "weak");
});
test("abc is weak", () => assert.equal(checkPasswordStrength("abc").strength, "weak"));
test("eight letters with mixed case is medium", () => {
  assert.equal(checkPasswordStrength("Password").strength, "medium");
});
test("strong password passes all five rules", () => {
  assert.deepEqual(checkPasswordStrength("Str0ng!Pass#2026"), { score: 5, strength: "strong", feedback: [] });
});
test("feedback identifies missing character classes", () => {
  const result = checkPasswordStrength("abcdefgh");
  assert.ok(result.feedback.includes("Add an uppercase letter"));
  assert.ok(result.feedback.includes("Add a digit"));
  assert.ok(result.feedback.includes("Add a special character"));
});
test("empty, whitespace and non-string input are weak without crashing", () => {
  for (const password of ["", "        ", null, undefined, 123, {}]) {
    assert.equal(checkPasswordStrength(password).strength, "weak");
  }
});
test("very long password is weak before expensive hashing", () => {
  assert.equal(checkPasswordStrength("Ab1!" + "x".repeat(10000)).strength, "weak");
});
test("bcrypt byte boundary includes Unicode", () => {
  assert.equal(checkPasswordStrength("Ab1!" + "x".repeat(68)).strength, "strong");
  assert.equal(checkPasswordStrength("Ab1!" + "x".repeat(69)).strength, "weak");
  assert.equal(checkPasswordStrength("Ab1!" + "é".repeat(35)).strength, "weak");
});
