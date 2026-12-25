import unittest

from release.checker import needs_update, newest


class Acceptance(unittest.TestCase):
    def test_two_digit_parts_sort_by_value(self):
        self.assertEqual(newest(["1.9.0", "1.10.0", "1.2.0"]), "1.10.0")

    def test_update_across_two_digits(self):
        self.assertTrue(needs_update("2.9", ["2.10"]))

    def test_release_candidate_is_older_than_the_release(self):
        self.assertFalse(needs_update("2.0.0", ["2.0.0rc1"]))
