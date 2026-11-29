const currentUser = localStorage.getItem("username");
const messagesBox = document.getElementById("messages");
const messageForm = document.getElementById("message-form");
const messageInput = document.getElementById("message-input");
const sendButton = messageForm.querySelector("button");
const statusLabel = document.getElementById("status");
const userList = document.getElementById("user-list");

function addUser(user) {
  const item = document.createElement("li");
  item.textContent = user.username;
  if (user.username === currentUser) {
    item.setAttribute("aria-current", "true");
  }
  userList.appendChild(item);
}

async function loadUsers() {
  try {
    const response = await fetch("/api/auth/users");
    if (!response.ok) {
      throw new Error("Could not load users");
    }
    const data = await response.json();
    for (const user of data.users) {
      addUser(user);
    }
  } catch {
    addUser({ username: currentUser });
  }
}

function addMessage(message) {
  const item = document.createElement("div");
  item.className = "message";
  if (message.sender === currentUser) {
    item.classList.add("mine");
  }

  const sender = document.createElement("strong");
  sender.textContent = message.sender;
  const time = document.createElement("time");
  time.dateTime = message.sent_at;
  time.textContent = new Date(message.sent_at).toLocaleTimeString([], {
    hour: "2-digit", minute: "2-digit"
  });
  const text = document.createElement("p");
  // Treat user content as text, so it cannot run as HTML.
  text.textContent = message.text;

  item.append(sender, time, text);
  messagesBox.appendChild(item);
}

async function loadMessages() {
  try {
    const response = await fetch("/api/messages");
    const data = await response.json();
    if (!response.ok) {
      statusLabel.textContent = data.error || "Could not load messages.";
      return;
    }

    messagesBox.replaceChildren();
    for (const message of data.messages) {
      addMessage(message);
    }
    messagesBox.scrollTop = messagesBox.scrollHeight;
    statusLabel.textContent = data.count + " messages";
  } catch {
    statusLabel.textContent = "Could not load messages. Please try again.";
  }
}

messageForm.addEventListener("submit", async function (event) {
  event.preventDefault();
  const text = messageInput.value.trim();
  if (!currentUser || !text || sendButton.disabled) {
    return;
  }

  sendButton.disabled = true;
  try {
    const response = await fetch("/api/messages", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sender: currentUser, text })
    });
    const data = await response.json();
    if (!response.ok) {
      statusLabel.textContent = data.error || "Could not send message.";
      return;
    }

    addMessage(data.message);
    messagesBox.scrollTop = messagesBox.scrollHeight;
    messageInput.value = "";
    statusLabel.textContent = "Sent";
  } catch {
    statusLabel.textContent = "Could not send message. Please try again.";
  } finally {
    sendButton.disabled = false;
  }
});

document.getElementById("logout-btn").addEventListener("click", function () {
  localStorage.removeItem("username");
  window.location.replace("index.html");
});

if (currentUser) {
  document.getElementById("current-user").textContent = currentUser;
  loadUsers();
  loadMessages();
} else {
  window.location.replace("index.html");
}
