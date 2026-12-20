"""Stand-ins for the apps in the end-to-end tests: fixed answers, standard library only.

    python3 e2e/stubs/apps.py            pomale on 5601, kochma on 5602, a slow app on 5603,
                                         machma on 5604, fahrma on 5605

Each answers only the one path the overview reads, and only with the right key, like the real
apps: pomale with a person's key (Bearer pm_…), kochma with the household's key (Bearer ak_…)
for household 3, machma with the household's key for household 2, fahrma with a person's key
for group 5 (each person gets their own reservation marked and their own balance). PUT /_e2e {"down": true} on a port makes that app answer 503 until it is
switched back, to see one card fail while the others stay. Each also answers the health check
(GET /api/health) with a version, as the real apps do.

kochma and fahrma name their entries (recipe_id, id), so their rows open the entry itself; machma
answers like a version from before it did (no id), and its rows stay text.
"""

import json
import os
import sys
import threading
import time
from datetime import UTC, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

POMALE_KEYS = {"pm_e2e-erika-0001", "pm_e2e-sam-0002"}
KOCHMA_KEY = "ak_e2e-household-01"
KOCHMA_GROUP = 3
MACHMA_KEY = "ak_e2e-chores-01"
MACHMA_GROUP = 2
# Key → the person it belongs to in fahrma
FAHRMA_KEYS = {"ak_e2e-car-erika-01": "Erika", "ak_e2e-car-sam-02": "Sam"}
FAHRMA_GROUP = 5
FAHRMA_BALANCES = {"Erika": -1240, "Sam": 1240}
# Longer than the overview waits for an answer (3 s)
SLOW_SECONDS = 5
# What each app reports at /api/health; machma's is older than the first that understands ?via=provider
VERSIONS = {"pomale": "1.1.0", "kochma": "1.2.0", "machma": "0.1.0-rc.1", "fahrma": "0.16.0"}


def today() -> datetime:
    return datetime.now(UTC)


def pomale_today() -> dict:
    return {
        "date": today().date().isoformat(),
        "due": 3,
        "done": 1,
        "open": [
            {"name": "Lesen", "state": "open", "progress": "10 / 20 Seiten", "id": 7},
            {"name": "Spazieren gehen", "state": "open", "progress": None, "id": 8},
        ],
        "message": "Noch zwei für heute.",
    }


def kochma_today() -> dict:
    tomorrow = (today() + timedelta(days=1)).date().isoformat()
    return {
        "day": today().date().isoformat(),
        "meals": [
            {"slot": "Mittag", "kind": "recipe", "title": "Linsensuppe", "recipe_id": 7, "done": True},
            {"slot": "Abend", "kind": "recipe", "title": "Gulasch", "recipe_id": 12, "done": False},
        ],
        "shopping": [{"text": text} for text in ["Milch", "Brot", "Paprika", "Zwiebeln", "Kümmel"]],
        "expiring": [{"name": "Joghurt", "best_before": tomorrow, "leftovers": False}],
    }


def machma_today() -> dict:
    day = today().date()
    return {
        "date": day.isoformat(),
        "due": [
            {"title": "Bad putzen", "list": "Wohnung", "due_on": (day - timedelta(days=2)).isoformat(),
             "overdue_days": 2, "turn_name": "Sam"},
            {"title": "Müll hinaustragen", "list": "Wohnung", "due_on": day.isoformat(), "overdue_days": 0,
             "turn_name": None},
        ],
        "more": 0,
        "done": 1,
    }  # fmt: skip


def fahrma_today(person: str) -> dict:
    day = today().date()
    tomorrow = day + timedelta(days=1)
    return {
        "date": day.isoformat(),
        "reservations": [
            {"id": 31, "car": "Golf", "starts_at": f"{day}T14:00:00", "ends_at": f"{day}T18:00:00", "name": "Erika",
             "mine": person == "Erika"},
            {"id": 32, "car": "Golf", "starts_at": f"{tomorrow}T07:30:00", "ends_at": f"{tomorrow}T09:00:00",
             "name": "Sam", "mine": person == "Sam"},
        ],
        "open_trips": [],
        "balance": {"cents": FAHRMA_BALANCES[person], "currency": "EUR"},
    }  # fmt: skip


class App(BaseHTTPRequestHandler):
    kind = ""
    down = False

    def log_message(self, format, *args):  # noqa: A002 - quiet unless asked
        if os.getenv("STUB_LOG"):
            super().log_message(format, *args)

    def send(self, status: int, body: dict) -> None:
        data = json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def bearer(self) -> str:
        value = self.headers.get("Authorization", "")
        return value[7:] if value.startswith("Bearer ") else ""

    def do_PUT(self):  # noqa: N802 - http.server's naming
        if self.path != "/_e2e":
            return self.send(404, {"detail": "not found"})
        length = int(self.headers.get("Content-Length", "0"))
        type(self).down = bool(json.loads(self.rfile.read(length) or b"{}").get("down"))
        self.send(200, {"down": type(self).down})

    def do_GET(self):  # noqa: N802
        if self.path == "/":
            # The app itself, where the cards link to
            return self.send(200, {"app": self.kind})
        if type(self).down:
            return self.send(503, {"detail": "down"})
        if self.kind == "slow":
            time.sleep(SLOW_SECONDS)
            return self.send(200, pomale_today())
        if self.path == "/api/health":
            return self.send(200, {"status": "ok", "version": VERSIONS[self.kind]})
        if self.kind == "pomale" and self.path == "/api/v1/today":
            if self.bearer() not in POMALE_KEYS:
                return self.send(401, {"detail": "invalid key"})
            return self.send(200, pomale_today())
        if self.kind == "kochma" and self.path.startswith("/api/v1/groups/") and self.path.endswith("/today"):
            if self.bearer() != KOCHMA_KEY:
                return self.send(401, {"detail": {"code": "token_invalid"}})
            if self.path != f"/api/v1/groups/{KOCHMA_GROUP}/today":
                return self.send(404, {"detail": {"code": "group_not_found"}})
            return self.send(200, kochma_today())
        if self.kind == "machma" and self.path.startswith("/api/v1/groups/") and self.path.endswith("/today"):
            if self.bearer() != MACHMA_KEY:
                return self.send(401, {"detail": {"code": "token_invalid"}})
            if self.path != f"/api/v1/groups/{MACHMA_GROUP}/today":
                return self.send(403, {"detail": {"code": "token_other_group"}})
            return self.send(200, machma_today())
        if self.kind == "fahrma" and self.path.startswith("/api/v1/groups/") and self.path.endswith("/today"):
            person = FAHRMA_KEYS.get(self.bearer())
            if person is None:
                return self.send(401, {"detail": {"code": "token_invalid"}})
            if self.path != f"/api/v1/groups/{FAHRMA_GROUP}/today":
                return self.send(403, {"detail": {"code": "token_other_group"}})
            return self.send(200, fahrma_today(person))
        return self.send(404, {"detail": "not found"})


def serve(kind: str, port: int) -> ThreadingHTTPServer:
    handler = type(f"{kind.title()}App", (App,), {"kind": kind, "down": False})
    server = ThreadingHTTPServer(("0.0.0.0", port), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def main() -> None:
    base = int(sys.argv[1]) if len(sys.argv) > 1 else 5601
    kinds = ["pomale", "kochma", "slow", "machma", "fahrma"]
    for offset, kind in enumerate(kinds):
        serve(kind, base + offset)
    print(", ".join(f"{kind} :{base + offset}" for offset, kind in enumerate(kinds)), flush=True)
    threading.Event().wait()


if __name__ == "__main__":
    main()
