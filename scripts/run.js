// Local convenience launcher. No credentials or machine paths are committed here.
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const root = path.join(__dirname, "..");
const configFile = path.join(root, ".runtime.json");
const runtime = fs.existsSync(configFile) ? JSON.parse(fs.readFileSync(configFile, "utf8").replace(/^\uFEFF/, "")) : {};
const mode = process.argv[2] || "preview";
const env = { ...process.env };
const venv = path.join(root, ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
const python = runtime.python || (fs.existsSync(venv) ? venv : "python");
if (runtime.extraPythonPath) env.SOCKET_EXTRA_PATH = runtime.extraPythonPath;
let command = process.execPath;
let args;
switch (mode) {
  case "start": args = ["backend/server.js"]; break;
  case "preview": args = ["--env-file=.env.preview", "backend/server.js"]; break;
  case "test": args = ["--test"]; break;
  case "integration":
    env.SOCKET_PYTHON = python;
    args = ["--env-file=.env.test", "--test", "integration/check-api.js"];
    break;
  case "browser":
    env.RUN_BROWSER = "1";
    args = ["--test", "integration/check-browser.js"];
    break;
  case "socket":
  case "client":
    command = python;
    args = ["scripts/run-python.py", mode === "socket" ? "socket-engine/server.py" : "socket-engine/client.py"];
    break;
  default:
    console.error("Use start, preview, test, socket, client, integration, or browser.");
    process.exit(1);
}
const result = spawnSync(command, args, { cwd: root, env, stdio: "inherit" });
if (result.error) console.error(result.error.message);
process.exit(result.status === null ? 1 : result.status);
