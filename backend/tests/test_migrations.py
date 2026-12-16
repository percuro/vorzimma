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


if __name__ == "__main__":
    unittest.main()
