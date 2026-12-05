"""Interactive TLS client. Trusts the local certificate and verifies localhost."""
import argparse
from getpass import getpass
import json
from pathlib import Path
import socket
import ssl
import threading

ROOT = Path(__file__).resolve().parent.parent


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="localhost")
    parser.add_argument("--port", type=int, default=5000)
    parser.add_argument("--ca", default=str(ROOT / "certs" / "cert.pem"))
    args = parser.parse_args()
    username = input("Username: ").strip()
    password = getpass("Password: ")
    context = ssl.create_default_context(cafile=args.ca)
    with socket.create_connection((args.host, args.port), timeout=10) as raw:
        with context.wrap_socket(raw, server_hostname=args.host) as connection:
            connection.settimeout(None)
            reader = connection.makefile("rb")

            def send(payload):
                connection.sendall((json.dumps(payload) + "\n").encode())

            send({"op": "login", "username": username, "password": password})
            password = None
            first = json.loads(reader.readline())
            if first.get("type") != "login":
                print(first.get("error", "Login failed"))
                return
            print("Connected. Type a message, /delete ID, or /quit.")
            finished = threading.Event()

            def receive():
                try:
                    for line in reader:
                        event = json.loads(line)
                        if event["type"] == "message":
                            text = "[Warning: message authentication failed]" if event["tampered"] else event["text"]
                            print(f"\n#{event['id']} {event['sender']}: {text}")
                        elif event["type"] == "error":
                            print(f"\nError {event['status']}: {event['error']}")
                        elif event["type"] == "deleted":
                            print(f"\nDeleted #{event['id']}")
                        elif event["type"] == "bye":
                            break
                except (OSError, ValueError):
                    pass
                finally:
                    finished.set()

            worker = threading.Thread(target=receive, daemon=True)
            worker.start()
            try:
                while not finished.is_set():
                    text = input("> ")
                    if text == "/quit":
                        send({"op": "quit"})
                        break
                    if text.startswith("/delete "):
                        try:
                            send({"op": "delete", "id": int(text.split(maxsplit=1)[1])})
                        except ValueError:
                            print("Use /delete followed by a numeric message id.")
                    elif text.strip():
                        send({"op": "send", "text": text})
            except (EOFError, KeyboardInterrupt, OSError):
                pass
            finally:
                connection.shutdown(socket.SHUT_RDWR)
                worker.join(timeout=2)
                reader.close()


if __name__ == "__main__":
    main()
