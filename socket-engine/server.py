"""Thread per TLS connection, sharing the web app's accounts and encrypted history."""
import json
import logging
import os
from pathlib import Path
import re
import select
import socket
import socketserver
import ssl
import time

import bcrypt
from cryptography.exceptions import InvalidTag
from dotenv import load_dotenv
from crypto_utils import decrypt_text, encrypt_text, unwrap_key, wrap_key
import models

ROOT = Path(__file__).resolve().parent.parent
MAX_FRAME = 8192
LOG = logging.getLogger("secure-chat-socket")


class ChatServer(socketserver.ThreadingMixIn, socketserver.TCPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(self, address, tls, master_key):
        self.tls = tls
        self.master_key = master_key
        self.dummy_hash = bcrypt.hashpw(os.urandom(32).hex().encode(), bcrypt.gensalt(12))
        super().__init__(address, ChatHandler)


class ChatHandler(socketserver.BaseRequestHandler):
    def send(self, payload):
        self.connection.sendall((json.dumps(payload, ensure_ascii=True) + "\n").encode("utf-8"))

    def error(self, status, message):
        self.send({"type": "error", "status": status, "error": message})

    def login(self, command):
        username = command.get("username")
        password = command.get("password")
        if command.get("op") != "login":
            self.error(401, "please log in first")
            return False
        if not isinstance(username, str) or not re.fullmatch(r"[A-Za-z0-9_]{3,20}", username.strip()):
            self.error(400, "invalid login input")
            return False
        if not isinstance(password, str) or not password.strip() or len(password.encode("utf-8")) > 72:
            self.error(400, "invalid login input")
            return False
        user = models.find_user(self.database, username.strip().lower())
        stored = user["password_hash"].encode() if user else self.server.dummy_hash
        matches = bcrypt.checkpw(password.encode("utf-8"), stored)
        if not user or not matches:
            self.error(401, "invalid username or password")
            return False
        self.user = user
        self.session_key = os.urandom(32)
        self.session_id = models.start_session(
            self.database, user["id"], wrap_key(self.session_key, self.server.master_key)
        )
        self.send({"type": "login", "user": {
            "id": user["id"], "username": user["username"], "role": user["role"]
        }})
        return True

    def command(self, command):
        if not self.user:
            return self.login(command)
        op = command.get("op")
        allowed = models.permissions(self.database, self.user["id"])
        if op == "send":
            if "send_message" not in allowed:
                self.error(403, "you do not have permission to do this")
                return True
            text = command.get("text")
            # Match JavaScript's UTF-16 length check for astral Unicode characters.
            if not isinstance(text, str) or not text.strip() or len(text.encode("utf-16-le")) // 2 > 500:
                self.error(400, "text must contain 1 to 500 characters")
                return True
            saved = models.save_message(
                self.database, self.session_id, self.user["id"],
                encrypt_text(text.strip(), self.session_key),
            )
            self.send({"type": "sent", "id": saved["id"]})
        elif op == "delete":
            if "delete_any_message" not in allowed:
                self.error(403, "you do not have permission to do this")
                return True
            message_id = command.get("id")
            if type(message_id) is not int or not 0 < message_id <= 2147483647:
                self.error(400, "id must be a positive whole number")
            elif not models.delete_message(self.database, message_id):
                self.error(404, "message not found")
            else:
                self.send({"type": "deleted", "id": message_id})
        elif op == "quit":
            self.send({"type": "bye"})
            return False
        else:
            self.error(400, "unknown operation")
        return True

    def poll(self):
        # Reload before every history delivery so revoked access takes effect.
        if "read_messages" not in models.permissions(self.database, self.user["id"]):
            self.error(403, "you do not have permission to read messages")
            return False
        for row in models.get_messages(self.database, self.last_id):
            try:
                key = unwrap_key(row["wrapped_key"], self.server.master_key)
                text = decrypt_text(row["encrypted_text"], key)
            except (ValueError, InvalidTag):
                # Never send failed authentication output as plaintext.
                text = None
            self.send({
                "type": "message", "id": row["id"], "sender": row["sender"],
                "text": text, "tampered": text is None, "sentAt": row["sent_at"].isoformat(),
            })
            self.last_id = row["id"]
        return True

    def handle(self):
        self.user = None
        self.session_id = None
        self.database = None
        self.last_id = 0
        self.request.settimeout(10)
        try:
            # TLS negotiation happens inside this client thread, never on the accept loop.
            with self.server.tls.wrap_socket(self.request, server_side=True) as self.connection:
                self.connection.settimeout(5)
                self.database = models.connect()  # Each thread owns its database connection.
                pending = b""
                next_poll = 0
                login_deadline = time.monotonic() + 30
                while True:
                    now = time.monotonic()
                    if not self.user and now >= login_deadline:
                        self.error(401, "login timed out")
                        break
                    if self.user and now >= next_poll:
                        if not self.poll():
                            break
                        next_poll = now + 1
                    ready = self.connection.pending() or select.select([self.connection], [], [], 0.25)[0]
                    if not ready:
                        continue
                    chunk = self.connection.recv(4096)
                    if not chunk:
                        break
                    pending += chunk
                    if len(pending) > MAX_FRAME:
                        self.error(400, "request is too large")
                        break
                    while b"\n" in pending:
                        line, pending = pending.split(b"\n", 1)
                        try:
                            command = json.loads(line)
                            if not isinstance(command, dict):
                                raise ValueError("object required")
                        except (ValueError, UnicodeError):
                            self.error(400, "invalid JSON object")
                            continue
                        if not self.command(command):
                            return
        except (OSError, ssl.SSLError):
            pass  # Disconnect or TLS handshake failure.
        except Exception:
            LOG.exception("Socket request failed")
            try:
                self.error(500, "internal server error")
            except OSError:
                pass
        finally:
            if self.database:
                try:
                    if self.session_id:
                        models.end_session(self.database, self.session_id)
                except Exception:
                    LOG.exception("Could not end chat session")
                finally:
                    self.database.close()


def main():
    load_dotenv(ROOT / ".env")
    for name in ("DB_NAME", "DB_USER", "DB_PASSWORD", "MASTER_KEY"):
        if not os.environ.get(name):
            raise SystemExit(f"Missing {name} in .env")
    if not re.fullmatch(r"[0-9a-fA-F]{64}", os.environ["MASTER_KEY"]):
        raise SystemExit("MASTER_KEY must be exactly 64 hex characters")
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.minimum_version = ssl.TLSVersion.TLSv1_2
    # No plaintext fallback: create a certificate before running this server.
    tls.load_cert_chain(
        os.environ.get("SOCKET_CERT", str(ROOT / "certs" / "cert.pem")),
        os.environ.get("SOCKET_KEY", str(ROOT / "certs" / "key.pem")),
    )
    address = (os.environ.get("SOCKET_HOST", "127.0.0.1"), int(os.environ.get("SOCKET_PORT", "5000")))
    with ChatServer(address, tls, bytes.fromhex(os.environ["MASTER_KEY"])) as server:
        print(f"TLS socket server running at {address[0]}:{address[1]}", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    main()
