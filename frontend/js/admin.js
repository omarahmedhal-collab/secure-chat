const usersBody = document.getElementById("users-body");
const adminMessage = document.getElementById("admin-message");

function showMessage(text, type = "") {
  adminMessage.textContent = text;
  adminMessage.className = "form-message " + type;
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options, headers: { "Content-Type": "application/json" }
  });
  const data = await response.json();
  if (response.status === 401) {
    window.location.assign("index.html");
    throw new Error("Please log in.");
  }
  if (response.status === 403) throw new Error("Admins only. Your account cannot manage users.");
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}

function renderUser(user, myId) {
  const row = document.createElement("tr");
  const username = document.createElement("td");
  username.textContent = user.username + (user.id === myId ? " (you)" : "");
  const roleCell = document.createElement("td");
  const badge = document.createElement("span");
  badge.className = "role-badge role-" + user.role;
  badge.textContent = user.role;
  roleCell.appendChild(badge);
  const joined = document.createElement("td");
  joined.textContent = new Date(user.createdAt).toLocaleDateString();
  const actions = document.createElement("td");
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Role for " + user.username);
  for (const role of ["user", "moderator", "admin"]) {
    const option = document.createElement("option");
    option.value = role;
    option.textContent = role;
    select.appendChild(option);
  }
  select.value = user.role;
  const save = document.createElement("button");
  save.type = "button";
  save.className = "btn btn-small";
  save.textContent = "Save";
  select.disabled = user.id === myId;
  save.disabled = user.id === myId;
  save.addEventListener("click", async () => {
    save.disabled = true;
    select.disabled = true;
    row.classList.add("saving");
    showMessage("Saving...");
    try {
      const data = await api("/api/admin/users/" + user.id + "/role", {
        method: "PATCH", body: JSON.stringify({ role: select.value })
      });
      badge.textContent = data.user.role;
      badge.className = "role-badge role-" + data.user.role;
      showMessage("Updated " + user.username + "'s role.", "success");
    } catch (err) {
      select.value = badge.textContent;
      showMessage(err.message, "error");
    } finally {
      save.disabled = false;
      select.disabled = false;
      row.classList.remove("saving");
    }
  });
  actions.append(select, save);
  row.append(username, roleCell, joined, actions);
  usersBody.appendChild(row);
}

async function loadUsers() {
  showMessage("Loading users...");
  try {
    const me = await api("/api/auth/me");
    const { users } = await api("/api/admin/users");
    usersBody.replaceChildren();
    users.forEach((user) => renderUser(user, me.id));
    showMessage(users.length + " registered account(s).");
  } catch (err) {
    showMessage(err.message, "error");
  }
}
loadUsers();
