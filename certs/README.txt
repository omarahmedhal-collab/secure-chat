Local development certificates
==============================

key.pem is the private key: never commit it.
cert.pem is the certificate. Both are excluded by .gitignore.

The local certificate already created for this workspace includes localhost
and 127.0.0.1 subject alternative names. HTTPS starts automatically when both
files exist. The socket server requires TLS and has no plaintext fallback.

To create a new development certificate in a fresh checkout, use OpenSSL:

openssl req -x509 -newkey rsa:2048 -nodes -keyout certs/key.pem -out certs/cert.pem -days 365 -subj "/CN=localhost" -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

Or, with the Python socket dependencies installed:

python scripts/create-certificate.py

The Python helper refuses to overwrite an existing certificate or private key.
A self-signed certificate triggers a browser warning; for localhost development
choose Advanced, then Proceed to localhost. The Python socket client explicitly
trusts this certificate and still verifies its hostname.
