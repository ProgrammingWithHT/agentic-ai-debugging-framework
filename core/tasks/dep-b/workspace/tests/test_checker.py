import unittest

from release.checker import needs_update, newest


class CheckerTest(unittest.TestCase):
    def test_newest(self):
        self.assertEqual(newest(["1.2.0", "1.3.0", "1.1.9"]), "1.3.0")

    def test_needs_update(self):
        self.assertTrue(needs_update("1.0.0", ["1.1.0"]))
        self.assertFalse(needs_update("1.3.0", ["1.2.0", "1.3.0"]))

    def test_empty_list(self):
        with self.assertRaises(ValueError):
            newest([])
