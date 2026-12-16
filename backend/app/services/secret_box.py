"""Encrypts the apps' keys before they are stored (Fernet: AES-128-CBC with HMAC-SHA256).

The key comes from SECRETS_KEY (app.config.get_secrets_key) and is never stored with the data.
If it changes, stored keys can no longer be read: `unseal` returns None and the person enters
the key again.
"""

from cryptography.fernet import Fernet, InvalidToken

from app.config import get_secrets_key

HINT_LENGTH = 4


def _fernet() -> Fernet:
    return Fernet(get_secrets_key())


def seal(value: str) -> str:
    return _fernet().encrypt(value.encode("utf-8")).decode("ascii")


def unseal(value: str) -> str | None:
    try:
        return _fernet().decrypt(value.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        return None


def hint(value: str) -> str:
    """The last characters, to tell two keys apart without showing them."""
    return value[-HINT_LENGTH:]
