import unittest

from app.main import start
from app.settings import load, merge


class SettingsTest(unittest.TestCase):
    def test_override_wins(self):
        self.assertEqual(merge({"port": 8000}, {"port": 9000})["port"], 9000)

    def test_nested_keys_survive(self):
        merged = load({"db": {"host": "localhost", "pool": 5}}, {"db": {"host": "db1"}})
        self.assertEqual(merged["db"], {"host": "db1", "pool": 5})

    def test_service_starts(self):
        self.assertEqual(start(), "listening on 8000, database localhost")
