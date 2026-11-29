const maxPasswordLength = 128;
const maxPasswordScore = 5;

function checkPasswordStrength(password) {
  if (typeof password !== "string") {
    password = "";
  }

  const passwordLength = Array.from(password).length;
  if (passwordLength > maxPasswordLength) {
    return {
      score: 0,
      strength: "weak",
      feedback: [`Use at most ${maxPasswordLength} characters`]
    };
  }

  let score = 0;
  const feedback = [];
  const isLongEnough = passwordLength >= 8;

  if (isLongEnough) {
    score += 1;
  } else {
    feedback.push("Use at least 8 characters");
  }

  const specialCharacters = "!@#$%^&*()-_=+[]{};:'\",.<>/?\\|`~";
  let hasSpecialCharacter = false;

  for (const char of password) {
    if (specialCharacters.includes(char)) {
      hasSpecialCharacter = true;
      break;
    }
  }

  if (/[A-Z]/.test(password)) {
    score += 1;
  } else {
    feedback.push("Add an uppercase letter");
  }
  if (/[a-z]/.test(password)) {
    score += 1;
  } else {
    feedback.push("Add a lowercase letter");
  }
  if (/[0-9]/.test(password)) {
    score += 1;
  } else {
    feedback.push("Add a digit");
  }
  if (hasSpecialCharacter) {
    score += 1;
  } else {
    feedback.push("Add a special character");
  }

  let strength = "weak";
  if (score === maxPasswordScore) {
    strength = "strong";
  } else if (isLongEnough && score >= 3) {
    strength = "medium";
  }

  return { score, strength, feedback };
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { checkPasswordStrength, maxPasswordLength };
}
