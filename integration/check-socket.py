"""Real TLS, threads, bcrypt and cross-language encryption checks, called by Node."""
import json
import os
from pathlib import Path
import select
import socket
import ssl
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "socket-engine"))
import models
from crypto_utils import unwrap_key

assert os.environ["DB_NAME"].endswith("_test")
PORT = int(os.environ["SOCKET_PORT"])
context = ssl.create_default_context(cafile=str(ROOT / "certs/cert.pem"))


class Client:
    def __init__(self):
        self.connection = context.wrap_socket(
            socket.create_connection(("localhost", PORT), timeout=5), server_hostname="localhost"
        )
        self.connection.settimeout(8)
        self.reader = self.connection.makefile("rb")

    def send(self, payload):
        self.connection.sendall((json.dumps(payload) + "\n").encode())

    def until(self, predicate):
        deadline = time.monotonic() + 10
        while time.monotonic() < deadline:
            line = self.reader.readline()
            assert line, "socket closed unexpectedly"
            event = json.loads(line)
            if predicate(event):
                return event
        raise AssertionError("event did not arrive")

    def login(self, username):
        self.send({"op": "login", "username": username, "password": os.environ["TEST_PASSWORD"]})
        event = self.until(lambda e: e["type"] in ("login", "error"))
        assert event["type"] == "login", event

    def close(self):
        try:
            self.send({"op": "quit"})
            self.until(lambda e: e["type"] == "bye")
        finally:
            self.reader.close()
            self.connection.close()


server = subprocess.Popen([sys.executable, "scripts/run-python.py", "socket-engine/server.py"], cwd=ROOT, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
clients = []
try:
    deadline = time.monotonic() + 10
    while True:
        try:
            first = Client()
            clients.append(first)
            break
        except ConnectionRefusedError:
            if server.poll() is not None or time.monotonic() > deadline:
                raise AssertionError(server.communicate()[1].decode())
            time.sleep(0.05)
    # Leave this TLS peer unauthenticated. Another client must still be accepted.
    second = Client()
    clients.append(second)
    second.login(os.environ["TEST_MODERATOR"])
    first.login(os.environ["TEST_USERNAME"])
    first.until(lambda e: e.get("text") == "web-to-socket مرحبا")
    first.send({"op": "send", "text": "socket-to-web مرحبا"})
    sent = first.until(lambda e: e["type"] == "sent")
    second.until(lambda e: e.get("id") == sent["id"] and e["type"] == "message")
    first.send({"op": "delete", "id": sent["id"]})
    assert first.until(lambda e: e["type"] == "error")["status"] == 403

    # Verify three independent connection keys, including two logins for one user.
    third = Client()
    clients.append(third)
    third.login(os.environ["TEST_USERNAME"])
    with models.connect() as conn, conn.cursor() as cur:
        cur.execute(
            """SELECT cs.wrapped_key FROM chat_sessions cs JOIN users u ON u.id = cs.user_id
               WHERE u.username = %s AND cs.ended_at IS NULL ORDER BY cs.id DESC LIMIT 2""",
            (os.environ["TEST_USERNAME"],),
        )
        keys = [unwrap_key(row["wrapped_key"], bytes.fromhex(os.environ["MASTER_KEY"])) for row in cur.fetchall()]
        assert len(keys) == 2 and keys[0] != keys[1]

    # Delete a dedicated socket message as moderator; keep the cross-language one for Node.
    second.send({"op": "send", "text": "delete this socket message"})
    disposable = second.until(lambda e: e["type"] == "sent")["id"]
    second.send({"op": "delete", "id": disposable})
    assert second.until(lambda e: e["type"] == "deleted")["id"] == disposable

    # Role revocation applies to existing socket connections.
    with models.connect() as conn, conn.cursor() as cur:
        cur.execute(
            "UPDATE users SET role_id = (SELECT id FROM roles WHERE name = 'user') WHERE username = %s",
            (os.environ["TEST_MODERATOR"],),
        )
    second.send({"op": "delete", "id": sent["id"]})
    assert second.until(lambda e: e["type"] == "error")["status"] == 403
    with models.connect() as conn, conn.cursor() as cur:
        cur.execute(
            "UPDATE users SET role_id = (SELECT id FROM roles WHERE name = 'moderator') WHERE username = %s",
            (os.environ["TEST_MODERATOR"],),
        )
    print("PASS: TLS verification, concurrent clients, Node/Python decryption, fresh keys, RBAC and live role revocation")
finally:
    for client in clients:
        client.close()
    server.terminate()
    server.communicate(timeout=5)
