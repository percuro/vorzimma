"""Replace the key this app signs its answers to other apps with (LOGIN_PROVIDER).

docker compose exec app python -m app.cli.new_signing_key

Only needed if the key may have leaked. Nobody is logged out; the apps fetch the new key by
themselves at the next sign-in.
"""

import argparse

from app.db.database import SessionLocal
from app.services import signing_keys


def main() -> None:
    argparse.ArgumentParser(description="Replace the signing key of the login provider").parse_args()
    db = SessionLocal()
    try:
        print(f"New signing key: {signing_keys.replace(db).kid}")
    finally:
        db.close()


if __name__ == "__main__":
    main()
