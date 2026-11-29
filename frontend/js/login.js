const loginForm = document.getElementById("login-form");
const usernameInput = document.getElementById("username");
const passwordInput = document.getElementById("password");
const submitButton = loginForm.querySelector("button");
const formMessage = document.getElementById("form-message");

loginForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  if (submitButton.disabled) {
    return;
  }

  const username = usernameInput.value.trim();
  const password = passwordInput.value;
  formMessage.className = "error";
  formMessage.textContent = "";

  if (!username || !password.trim()) {
    formMessage.textContent = "Enter your username and password.";
    return;
  }

  submitButton.disabled = true;
  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password })
    });
    const data = await response.json();
    if (!response.ok) {
      formMessage.textContent = data.error || "Could not log in.";
      return;
    }

    localStorage.setItem("username", data.username);
    window.location.assign("chat.html");
  } catch {
    formMessage.textContent = "Could not log in. Please try again.";
  } finally {
    submitButton.disabled = false;
  }
});
