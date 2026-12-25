import unittest

import torchlite
from model.classifier import Classifier


class ClassifierTest(unittest.TestCase):
    def test_one_score_per_class(self):
        scores = Classifier()(torchlite.ones(4, 32))
        self.assertEqual(scores.shape, (4, 10))
