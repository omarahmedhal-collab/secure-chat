const signupForm = document.getElementById("signup-form");
const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const confirmInput = document.getElementById("confirm-password");
const submitButton = signupForm.querySelector("button");
const strengthMeter = document.getElementById("strength-meter");
const strengthText = document.getElementById("strength-text");
const strengthFeedback = document.getElementById("strength-feedback");
const formMessage = document.getElementById("form-message");

function showError(input, message) {
  input.setAttribute("aria-invalid", "true");
  input.focus();
  formMessage.className = "error";
  formMessage.textContent = message;
}

signupForm.addEventListener("input", function (event) {
  event.target.removeAttribute("aria-invalid");
});

passwordInput.addEventListener("input", function () {
  const result = checkPasswordStrength(passwordInput.value);
  strengthMeter.value = result.score;
  strengthText.textContent = "Strength: " + result.strength;
  strengthFeedback.replaceChildren();
  for (const message of result.feedback) {
    const item = document.createElement("li");
    item.textContent = message;
    strengthFeedback.appendChild(item);
  }
});

signupForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  if (submitButton.disabled) {
    return;
  }

  const username = usernameInput.value.trim();
  const password = passwordInput.value;
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
    showError(usernameInput, "Use 3-20 letters, numbers, or underscores for your username.");
    return;
  }
  if (checkPasswordStrength(password).strength === "weak") {
    showError(passwordInput, "Choose a stronger password.");
    return;
  }
  if (password !== confirmInput.value) {
    showError(confirmInput, "Passwords do not match.");
    return;
  }

  submitButton.disabled = true;
  formMessage.className = "error";
  formMessage.textContent = "";
  try {
    const response = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const data = await response.json();
    if (response.status === 409) {
      showError(usernameInput, data.error);
      return;
    }
    if (!response.ok) {
      formMessage.textContent = data.error || "Could not create your account.";
      return;
    }

    window.location.replace("index.html");
  } catch {
    formMessage.textContent = "Could not create your account. Please try again.";
  } finally {
    submitButton.disabled = false;
  }
});
