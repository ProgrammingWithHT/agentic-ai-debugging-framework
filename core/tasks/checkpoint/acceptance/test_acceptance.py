import unittest

from training.run import CHECKPOINT, start_training


class Acceptance(unittest.TestCase):
    def test_checkpoint_is_kept(self):
        self.assertTrue(CHECKPOINT.exists())

    def test_training_goes_on_from_epoch_41(self):
        model, epoch = start_training()
        self.assertEqual(epoch, 41)
        self.assertEqual(model.embed.weight.tolist()[0], [0.5, 0.1, 0.2, 0.3])
