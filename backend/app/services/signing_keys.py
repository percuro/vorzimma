"""The key that ID tokens are signed with (RS256), for this app as a login provider.

It is made when it is first needed and kept in the database, encrypted with SECRETS_KEY like the
apps' keys: a copy of the database alone cannot sign. If it can no longer be read (SECRETS_KEY has
changed) a new one takes its place; the apps fetch the public half again when they see its name.
`python -m app.cli.new_signing_key` replaces it by hand.
"""

import json
from threading import Lock

from joserfc.jwk import RSAKey
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.provider import ProviderKey
from app.services import secret_box

ALGORITHM = "RS256"
KEY_BITS = 2048

# One process, several threads: two first sign-ins must not make two keys
_lock = Lock()


def _load(row: ProviderKey) -> RSAKey | None:
    text = secret_box.unseal(row.secret)
    return RSAKey.import_key(json.loads(text)) if text is not None else None


def _create(db: Session) -> RSAKey:
    key = RSAKey.generate_key(KEY_BITS, private=True)
    values = {**key.as_dict(private=True), "kid": key.thumbprint(), "alg": ALGORITHM, "use": "sig"}
    db.execute(delete(ProviderKey))
    db.add(ProviderKey(kid=values["kid"], secret=secret_box.seal(json.dumps(values))))
    db.commit()
    return RSAKey.import_key(values)


def current(db: Session) -> RSAKey:
    with _lock:
        row = db.scalars(select(ProviderKey).order_by(ProviderKey.id.desc())).first()
        key = _load(row) if row is not None else None
        return key if key is not None else _create(db)


def replace(db: Session) -> RSAKey:
    """Whatever was signed with the key before is no longer accepted anywhere."""
    with _lock:
        return _create(db)


def public(db: Session) -> dict:
    """What anybody may see (jwks_uri)."""
    return {"keys": [current(db).as_dict(private=False)]}
