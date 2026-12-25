import unittest

from metrics.smoothing import latest, moving_average


class SmoothingTest(unittest.TestCase):
    def test_newest_value(self):
        self.assertEqual(latest([2, 4, 6, 8], 2), 7.0)

    def test_no_readings(self):
        self.assertEqual(moving_average([], 3), [])

    def test_window_must_be_positive(self):
        with self.assertRaises(ValueError):
            moving_average([1], 0)
