import unittest

import torchlite
from model import config
from model.classifier import Classifier


class Acceptance(unittest.TestCase):
    def test_hidden_size_follows_the_config(self):
        model = Classifier()
        self.assertEqual(model.encoder.out_features, config.HIDDEN)
        self.assertEqual(model.head.in_features, config.HIDDEN)

    def test_single_example(self):
        self.assertEqual(Classifier()(torchlite.zeros(1, 32)).shape, (1, 10))
