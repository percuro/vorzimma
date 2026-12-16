import unittest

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


class InstanceDayTests(UsersSetupMixin, unittest.TestCase):
    def test_today_in_the_instance_time_zone(self):
        me = self.alex.get("/v1/auth/me").json()
        self.assertEqual((me["today"], me["timezone"]), ("2026-11-24", "UTC"))


if __name__ == "__main__":
    unittest.main()
