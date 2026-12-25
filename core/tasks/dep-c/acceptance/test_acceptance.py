import unittest

from tools.resolve import check, read_pins


class Acceptance(unittest.TestCase):
    def test_release_versions_are_kept(self):
        pins = read_pins()
        self.assertEqual((pins["textkit"], pins["reportgen"]), ("4.1", "1.8"))

    def test_tokenlib_suits_both_packages(self):
        self.assertIn(check()["tokenlib"], ("3.1", "3.3"))
