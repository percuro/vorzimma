import unittest

from app.models.user import BACKDROPS
from tests.support import UsersSetupMixin


class ProfileTests(UsersSetupMixin, unittest.TestCase):
    def test_locale_set_and_reset(self):
        self.assertIsNone(self.alex.get("/v1/auth/me").json()["locale"])
        me = self.alex.patch("/v1/auth/me", json={"locale": "en"}).json()
        self.assertEqual(me["locale"], "en")
        # Changing only the name keeps the language
        me = self.alex.patch("/v1/auth/me", json={"display_name": "Alexandra"}).json()
        self.assertEqual((me["display_name"], me["locale"]), ("Alexandra", "en"))
        self.assertIsNone(self.alex.patch("/v1/auth/me", json={"locale": None}).json()["locale"])
        self.assertEqual(self.alex.patch("/v1/auth/me", json={"locale": "fr"}).status_code, 422)

    def test_the_picture_behind_today(self):
        self.assertEqual(self.alex.get("/v1/auth/me").json()["backdrop"], "mountains")
        for backdrop in BACKDROPS:
            me = self.alex.patch("/v1/auth/me", json={"backdrop": backdrop}).json()
            self.assertEqual(me["backdrop"], backdrop)
        # Kept with the account: the same after changing something else, and other people keep theirs
        me = self.alex.patch("/v1/auth/me", json={"locale": "en", "backdrop": None}).json()
        self.assertEqual((me["backdrop"], me["locale"]), (BACKDROPS[-1], "en"))
        self.assertEqual(self.sam.get("/v1/auth/me").json()["backdrop"], "mountains")
        self.assertEqual(self.alex.patch("/v1/auth/me", json={"backdrop": "volcano"}).status_code, 422)

    def test_amounts_hidden_on_today(self):
        self.assertIs(self.alex.get("/v1/auth/me").json()["hide_amounts"], False)
        self.assertIs(self.alex.patch("/v1/auth/me", json={"hide_amounts": True}).json()["hide_amounts"], True)
        # Kept when something else changes, each person their own, and part of "my data"
        self.assertIs(self.alex.patch("/v1/auth/me", json={"locale": "en"}).json()["hide_amounts"], True)
        self.assertIs(self.sam.get("/v1/auth/me").json()["hide_amounts"], False)
        self.assertIs(self.alex.get("/v1/account/export.json").json()["account"]["hide_amounts"], True)
        self.assertIs(self.alex.patch("/v1/auth/me", json={"hide_amounts": False}).json()["hide_amounts"], False)


class InstanceDayTests(UsersSetupMixin, unittest.TestCase):
    def test_today_in_the_instance_time_zone(self):
        me = self.alex.get("/v1/auth/me").json()
        self.assertEqual((me["today"], me["timezone"]), ("2026-11-24", "UTC"))


if __name__ == "__main__":
    unittest.main()
