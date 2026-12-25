import unittest

import torchlite
from vision.net import DigitNet


class Acceptance(unittest.TestCase):
    def test_trained_layers_are_unchanged(self):
        net = DigitNet()
        self.assertEqual(net.conv1.weight.shape, (4, 1, 5, 5))
        self.assertEqual(net.conv2.weight.shape, (8, 4, 3, 3))
        self.assertEqual((net.conv1.padding, net.conv2.padding), (0, 0))

    def test_feature_map(self):
        self.assertEqual(DigitNet().features(torchlite.ones(1, 1, 20, 20)).shape, (1, 8, 3, 3))
