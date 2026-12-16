"""The migrations build the schema the models describe, on an empty database and back.

From the second migration on, add a test that fills the database as the previous release kept it
and checks that upgrading and the way back keep the data (see todo-app's test of the same name)."""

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


if __name__ == "__main__":
    unittest.main()
