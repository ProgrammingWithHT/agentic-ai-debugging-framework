import unittest

from metrics.smoothing import latest, moving_average


class Acceptance(unittest.TestCase):
    def test_one_result_for_every_position(self):
        self.assertEqual(moving_average([2, 4, 6, 8], 2), [2.0, 3.0, 5.0, 7.0])

    def test_series_shorter_than_the_window(self):
        self.assertEqual(moving_average([3, 5], 7), [3.0, 4.0])
        self.assertEqual(latest([3, 5], 7), 4.0)
