const loginForm = document.getElementById("login-form");
const formMessage = document.getElementById("form-message");
const submitButton = loginForm.querySelector("button");

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (submitButton.disabled) return;
  const username = document.getElementById("username").value.trim();
  const password = document.getElementById("password").value;
  formMessage.className = "form-message error";
  formMessage.textContent = "";
  if (!username || !password.trim()) {
    formMessage.textContent = "Enter your username and password.";
    return;
  }
  submitButton.disabled = true;
  try {
    const response = await fetch("/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const data = await response.json();
    if (!response.ok) {
      formMessage.textContent = data.error || "Could not log in.";
      return;
    }
    // The server sets an httpOnly session cookie; no localStorage credentials.
    window.location.assign("chat.html");
  } catch {
    formMessage.textContent = "Could not connect. Please try again.";
  } finally {
    submitButton.disabled = false;
  }
});
