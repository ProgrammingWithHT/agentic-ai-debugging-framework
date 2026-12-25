import unittest

import torchlite
from training.run import start_training


class RunTest(unittest.TestCase):
    def test_training_starts(self):
        model, _ = start_training()
        self.assertEqual(model(torchlite.ones(1, 4)).shape, (1, 2))
