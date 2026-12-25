import unittest

import torchlite
from attention.heads import merge_heads, split_heads


class HeadsTest(unittest.TestCase):
    def test_split_shape(self):
        x = torchlite.zeros(1, 3, 8)
        self.assertEqual(split_heads(x, 2).shape, (1, 2, 3, 4))

    def test_merge_shape(self):
        x = torchlite.zeros(1, 2, 3, 4)
        self.assertEqual(merge_heads(x).shape, (1, 3, 8))

    def test_width_must_divide(self):
        with self.assertRaises(ValueError):
            split_heads(torchlite.zeros(1, 3, 8), 3)
