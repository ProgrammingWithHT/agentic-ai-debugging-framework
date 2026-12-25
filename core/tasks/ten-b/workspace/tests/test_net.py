import unittest

import torchlite
from vision.net import DigitNet


class DigitNetTest(unittest.TestCase):
    def test_ten_scores_per_image(self):
        self.assertEqual(DigitNet()(torchlite.ones(2, 1, 20, 20)).shape, (2, 10))
