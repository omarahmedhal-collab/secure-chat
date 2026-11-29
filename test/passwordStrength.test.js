const assert = require("node:assert/strict");
const test = require("node:test");
const { checkPasswordStrength } = require("../frontend/js/passwordStrength.js");

test("classifies weak, medium, and strong passwords", () => {
  assert.equal(checkPasswordStrength("password").strength, "weak");
  assert.deepEqual(checkPasswordStrength("RiverTrail"), {
    score: 3,
    strength: "medium",
    feedback: ["Add a digit", "Add a special character"]
  });
  assert.deepEqual(checkPasswordStrength("River!42"), {
    score: 5,
    strength: "strong",
    feedback: []
  });
});

test("requires at least eight characters even if the other rules pass", () => {
  assert.deepEqual(checkPasswordStrength("Aa1!"), {
    score: 4,
    strength: "weak",
    feedback: ["Use at least 8 characters"]
  });
});

test("rates empty and whitespace-only passwords as weak", () => {
  assert.equal(checkPasswordStrength("").score, 0);
  assert.equal(checkPasswordStrength("").strength, "weak");
  assert.equal(checkPasswordStrength("        ").strength, "weak");
});

test("accepts 128 characters and reports longer passwords as weak", () => {
  const prefix = "Aa1!";
  assert.equal(checkPasswordStrength(prefix + "x".repeat(124)).strength, "strong");
  assert.deepEqual(checkPasswordStrength(prefix + "x".repeat(10_000)), {
    score: 0,
    strength: "weak",
    feedback: ["Use at most 128 characters"]
  });
});

test("counts Unicode characters toward length and uses ASCII for character checks", () => {
  assert.equal(checkPasswordStrength("École٣🙂x").score, 2);
  assert.equal(checkPasswordStrength("Aa1!xx🙂").strength, "weak");
  assert.equal(checkPasswordStrength("Aa1!xxx🙂").strength, "strong");
});
