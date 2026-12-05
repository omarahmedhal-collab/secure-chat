"""AES-256-GCM envelope format shared with backend/utils/crypto.js."""
import os
import re
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

PACKED = re.compile(r"[0-9a-fA-F]{24}:[0-9a-fA-F]{32}:(?:[0-9a-fA-F]{2})*")


def encrypt_text(plain: str, key: bytes) -> str:
    if len(key) != 32:
        raise ValueError("key must contain 32 bytes")
    iv = os.urandom(12)
    data = AESGCM(key).encrypt(iv, plain.encode("utf-8"), None)
    return f"{iv.hex()}:{data[-16:].hex()}:{data[:-16].hex()}"


def decrypt_text(packed: str, key: bytes) -> str:
    if len(key) != 32 or not isinstance(packed, str) or not PACKED.fullmatch(packed):
        raise ValueError("invalid encrypted value or key")
    iv, tag, ciphertext = (bytes.fromhex(part) for part in packed.split(":"))
    return AESGCM(key).decrypt(iv, ciphertext + tag, None).decode("utf-8")


def wrap_key(session_key: bytes, master_key: bytes) -> str:
    if len(session_key) != 32:
        raise ValueError("session key must contain 32 bytes")
    return encrypt_text(session_key.hex(), master_key)


def unwrap_key(wrapped: str, master_key: bytes) -> bytes:
    plain = decrypt_text(wrapped, master_key)
    if not re.fullmatch(r"[0-9a-fA-F]{64}", plain):
        raise ValueError("invalid wrapped key")
    return bytes.fromhex(plain)
