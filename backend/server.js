require("dotenv").config({ quiet: true });

const path = require("path");
const express = require("express");

const db = require("./db/db");
const messagesRoutes = require("./routes/messages");
const authRoutes = require("./routes/auth");

const app = express();
const PORT = process.env.PORT || 3000;

// Limit request size and serve the HTML, CSS, and browser scripts.
app.use(express.json({ limit: "10kb" }));

app.use(express.static(path.join(__dirname, "..", "frontend")));

app.use("/api/messages", messagesRoutes);
app.use("/api/auth", authRoutes);

app.use("/api", (req, res) => {
  res.status(404).json({ error: "endpoint not found" });
});

// Keep internal error details on the server.
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "invalid JSON body" });
  }
  if (err.type === "entity.too.large") {
    return res.status(413).json({ error: "request body is too large" });
  }
  console.error(err);
  res.status(500).json({ error: "internal server error" });
});

async function startServer() {
  try {
    const now = await db.testConnection();
    console.log("Connected to PostgreSQL at", now);
    app.listen(PORT, () => {
      console.log(`Server running at http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Database connection failed:", error.code || error.name, error.message);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  startServer();
}

module.exports = app;
