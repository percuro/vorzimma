"""The migrations build the schema the models describe, on an empty database and back, and keep
the data of the previous release on the way up and down."""

import sqlite3
import tempfile
import unittest
from pathlib import Path

from app.db.database import Base
from tests.migration_support import alembic


class MigrationTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.addCleanup(self.directory.cleanup)
        self.path = Path(self.directory.name) / "app.db"

    def query(self, sql: str) -> list[tuple]:
        connection = sqlite3.connect(self.path)
        try:
            return connection.execute(sql).fetchall()
        finally:
            connection.close()

    def execute(self, *statements: str) -> None:
        connection = sqlite3.connect(self.path)
        try:
            for statement in statements:
                connection.execute(statement)
            connection.commit()
        finally:
            connection.close()

    def tables(self) -> set[str]:
        rows = self.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
        return {name for (name,) in rows}

    def test_upgrade_creates_every_table_of_the_models(self):
        alembic(self.path, "upgrade", "head")
        self.assertEqual(self.tables() - {"alembic_version"}, set(Base.metadata.tables))

    def test_downgrade_removes_everything(self):
        alembic(self.path, "upgrade", "head")
        alembic(self.path, "downgrade", "base")
        self.assertEqual(self.tables(), {"alembic_version"})

    def test_0002_keeps_the_apps_and_passes_no_login_through(self):
        # As 0.1.0-rc.1 left it: one app, nothing about the provider yet
        alembic(self.path, "upgrade", "0001")
        connection = sqlite3.connect(self.path)
        try:
            connection.execute(
                "INSERT INTO sources (kind, name, public_url, position, enabled, created_at, updated_at) "
                "VALUES ('kochma', 'kochma', 'https://kochma.example.org', 1, 1, '2026-12-16', '2026-12-16')"
            )
            connection.commit()
        finally:
            connection.close()
        alembic(self.path, "upgrade", "head")
        self.assertEqual(
            self.query("SELECT name, public_url, pass_login FROM sources"),
            [
                ("kochma", "https://kochma.example.org", 0),
            ],
        )
        alembic(self.path, "downgrade", "0001")
        self.assertEqual(self.query("SELECT name FROM sources"), [("kochma",)])

    def test_0003_keeps_the_accounts_and_gives_everybody_the_mountains(self):
        # As 0.1.0-rc.14 left it: an account with an open session
        alembic(self.path, "upgrade", "0002")
        connection = sqlite3.connect(self.path)
        try:
            connection.execute(
                "INSERT INTO users (id, username, display_name, password_hash, is_active, role) "
                "VALUES (1, 'alex', 'Alex', 'x', 1, 'admin')"
            )
            columns = [row[1] for row in connection.execute("PRAGMA table_info(user_sessions)") if row[3]]
            values = {"user_id": 1, "auth_method": "password"}
            connection.execute(
                f"INSERT INTO user_sessions ({', '.join(columns)}) VALUES ({', '.join('?' * len(columns))})",
                [values.get(column, "2026-12-23 08:00:00") if column != "id" else 1 for column in columns],
            )
            connection.commit()
        finally:
            connection.close()
        alembic(self.path, "upgrade", "head")
        self.assertEqual(self.query("SELECT username, backdrop FROM users"), [("alex", "mountains")])
        # 0004 likewise: amounts are shown until somebody hides them
        self.assertEqual(self.query("SELECT username, hide_amounts FROM users"), [("alex", 0)])
        self.assertEqual(self.query("SELECT user_id FROM user_sessions"), [(1,)])
        alembic(self.path, "downgrade", "0003")
        self.assertEqual(self.query("SELECT username, backdrop FROM users"), [("alex", "mountains")])
        self.assertEqual(self.query("SELECT user_id FROM user_sessions"), [(1,)])
        alembic(self.path, "downgrade", "0002")
        self.assertEqual(self.query("SELECT username, role FROM users"), [("alex", "admin")])
        self.assertEqual(self.query("SELECT user_id FROM user_sessions"), [(1,)])

    def test_0005_keeps_the_keys_as_entered_by_hand_and_drops_connected_ones_on_the_way_back(self):
        # As 0.1.0-rc.20 left it: a person with a key for one app
        alembic(self.path, "upgrade", "0004")
        self.execute(
            "INSERT INTO users (id, username, display_name, password_hash, is_active, role) "
            "VALUES (1, 'alex', 'Alex', 'x', 1, 'admin')",
            "INSERT INTO sources (id, kind, name, public_url, position, enabled, pass_login, created_at, updated_at) "
            "VALUES (1, 'pomale', 'pomale', 'https://a.example.org', 1, 1, 0, '2026-12-16', '2026-12-16'), "
            "(2, 'kochma', 'kochma', 'https://b.example.org', 2, 1, 0, '2026-12-16', '2026-12-16')",
            "INSERT INTO source_keys (user_id, source_id, secret, hint, updated_at) "
            "VALUES (1, 1, 'sealed', '…abcd', '2026-12-16')",
        )
        alembic(self.path, "upgrade", "head")
        self.assertEqual(self.query("SELECT secret, scopes, group_id FROM source_keys"), [("sealed", None, None)])
        self.execute(
            "INSERT INTO source_keys (user_id, source_id, secret, hint, scopes, group_id, updated_at) "
            "VALUES (1, 2, 'connected', '…efgh', 'read', 9, '2026-12-28')"
        )
        alembic(self.path, "downgrade", "0004")
        self.assertEqual(self.query("SELECT source_id, secret FROM source_keys"), [(1, "sealed")])

    def test_0006_takes_the_displays_away_again_and_nothing_else(self):
        alembic(self.path, "upgrade", "0005")
        self.execute(
            "INSERT INTO users (id, username, display_name, password_hash, is_active, role) "
            "VALUES (1, 'alex', 'Alex', 'x', 1, 'admin')"
        )
        alembic(self.path, "upgrade", "head")
        self.execute("INSERT INTO displays (name, created_by_user_id, code_hash) VALUES ('Küche', 1, 'abc')")
        alembic(self.path, "downgrade", "0005")
        self.assertNotIn("displays", self.tables())
        self.assertEqual(self.query("SELECT username FROM users"), [("alex",)])

    def test_0007_takes_the_login_provider_away_again_and_nothing_else(self):
        alembic(self.path, "upgrade", "0006")
        self.execute(
            "INSERT INTO users (id, username, display_name, password_hash, is_active, role) "
            "VALUES (1, 'alex', 'Alex', 'x', 1, 'admin')",
            "INSERT INTO displays (name, created_by_user_id, code_hash) VALUES ('Küche', 1, 'abc')",
            "INSERT INTO user_sessions (user_id, token_hash, expires_at, auth_method) "
            "VALUES (1, 'a', '2030-01-01', 'password'), (1, 'b', '2030-01-01', 'oidc')",
        )
        alembic(self.path, "upgrade", "head")
        self.assertEqual(self.query("SELECT username, subject FROM users"), [("alex", None)])
        self.assertEqual(self.query("SELECT token_hash, proven FROM user_sessions"), [("a", 1), ("b", 0)])
        self.execute(
            "UPDATE users SET subject = 'one'",
            "INSERT INTO provider_clients (client_id, name, secret_hash, redirect_uri) "
            "VALUES ('c', 'kochma', 'abc', 'https://b.example.org/back')",
        )
        alembic(self.path, "downgrade", "0006")
        self.assertFalse({"provider_clients", "provider_grants", "provider_keys"} & set(self.tables()))
        self.assertEqual(self.query("SELECT username, role FROM users"), [("alex", "admin")])
        self.assertEqual(self.query("SELECT name, created_by_user_id FROM displays"), [("Küche", 1)])
        self.assertEqual(
            self.query("SELECT token_hash, auth_method FROM user_sessions"), [("a", "password"), ("b", "oidc")]
        )

    def test_0008_leaves_open_invitations_as_they_are_both_ways(self):
        alembic(self.path, "upgrade", "0007")
        self.execute(
            "INSERT INTO users (id, username, display_name, password_hash, is_active, role) "
            "VALUES (1, 'alex', 'Alex', 'x', 1, 'admin')",
            "INSERT INTO invitations (purpose, token_hash, role, note, created_by_user_id, expires_at) "
            "VALUES ('signup', 'abc', 'user', 'Anna', 1, '2030-01-01')",
        )
        alembic(self.path, "upgrade", "head")
        self.assertEqual(self.query("SELECT note, source_ids FROM invitations"), [("Anna", None)])
        self.execute(
            "UPDATE invitations SET source_ids = '1 2'",
            "INSERT INTO sources (id, kind, name, public_url, position, enabled, created_at, updated_at) "
            "VALUES (1, 'kochma', 'kochma', 'https://kochma.example.org', 1, 1, '2026-12-16', '2026-12-16')",
            "INSERT INTO source_invites (user_id, source_id, inviter_id) VALUES (1, 1, 1)",
        )
        alembic(self.path, "downgrade", "0007")
        self.assertNotIn("source_invites", self.tables())
        self.assertEqual(self.query("SELECT note, token_hash FROM invitations"), [("Anna", "abc")])
        self.assertEqual(self.query("SELECT name FROM sources"), [("kochma",)])


if __name__ == "__main__":
    unittest.main()
