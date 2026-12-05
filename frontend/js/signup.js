const signupForm = document.getElementById("signup-form");
const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const confirmInput = document.getElementById("confirm-password");
const submitButton = signupForm.querySelector("button");
const strengthMeter = document.getElementById("strength-meter");
const strengthFill = document.getElementById("strength-bar-fill");
const strengthText = document.getElementById("strength-text");
const strengthFeedback = document.getElementById("strength-feedback");
const formMessage = document.getElementById("form-message");

function showError(input, message) {
  input.setAttribute("aria-invalid", "true");
  input.focus();
  formMessage.className = "form-message error";
  formMessage.textContent = message;
}

signupForm.addEventListener("input", (event) => event.target.removeAttribute("aria-invalid"));
passwordInput.addEventListener("input", () => {
  const result = checkPasswordStrength(passwordInput.value);
  strengthFill.style.width = result.score * 20 + "%";
  strengthMeter.className = "strength-meter " + result.strength;
  strengthText.textContent = "Strength: " + result.strength;
  strengthMeter.setAttribute("aria-valuenow", result.score);
  strengthMeter.setAttribute("aria-valuetext", result.strength);
  strengthFeedback.replaceChildren();
  for (const message of result.feedback) {
    const item = document.createElement("li");
    item.textContent = message;
    strengthFeedback.appendChild(item);
  }
});

signupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submitButton.disabled) return;
  const username = usernameInput.value.trim();
  const password = passwordInput.value;
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    return showError(usernameInput, "Use 3-20 letters, numbers, or underscores.");
  }
  if (checkPasswordStrength(password).strength === "weak") {
    return showError(passwordInput, "Choose a stronger password.");
  }
  if (password !== confirmInput.value) return showError(confirmInput, "Passwords do not match.");
  submitButton.disabled = true;
  formMessage.textContent = "";
  formMessage.className = "form-message error";
  try {
    const response = await fetch("/api/auth/signup", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const data = await response.json();
    if (response.status === 409) return showError(usernameInput, data.error);
    if (!response.ok) {
      formMessage.textContent = data.error || "Could not create your account.";
      return;
    }
    window.location.replace("index.html");
  } catch {
    formMessage.textContent = "Could not connect. Please try again.";
  } finally {
    submitButton.disabled = false;
  }
});
