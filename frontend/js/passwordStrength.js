// Stage 2's five rules, capped at bcrypt's 72 UTF-8 bytes before hashing.
const maxPasswordLength = 128;
const maxPasswordBytes = 72;

function checkPasswordStrength(password) {
  if (typeof password !== "string") password = "";
  if (Array.from(password).length > maxPasswordLength || new TextEncoder().encode(password).length > maxPasswordBytes) {
    return { score: 0, strength: "weak", feedback: ["Use at most 72 UTF-8 bytes for your password"] };
  }
  const rules = [
    [Array.from(password).length >= 8, "Use at least 8 characters"],
    [/[A-Z]/.test(password), "Add an uppercase letter"],
    [/[a-z]/.test(password), "Add a lowercase letter"],
    [/[0-9]/.test(password), "Add a digit"],
    [/[!@#$%^&*()\-_=+\[\]{};:'",.<>/?\\|`~]/.test(password), "Add a special character"]
  ];
  const score = rules.filter(([passed]) => passed).length;
  const strength = score === 5 ? "strong" : rules[0][0] && score >= 3 ? "medium" : "weak";
  return { score, strength, feedback: rules.filter(([passed]) => !passed).map(([, message]) => message) };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { checkPasswordStrength, maxPasswordLength, maxPasswordBytes };
}
