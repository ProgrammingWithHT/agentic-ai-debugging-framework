import unittest

import torchlite
from attention.heads import merge_heads, split_heads


class Acceptance(unittest.TestCase):
    def setUp(self):
        self.x = torchlite.arange(24).view(1, 3, 8)

    def test_each_head_sees_its_own_slice_of_every_step(self):
        first = split_heads(self.x, 2).tolist()[0][0]
        self.assertEqual(first, [[0, 1, 2, 3], [8, 9, 10, 11], [16, 17, 18, 19]])

    def test_split_then_merge_changes_nothing(self):
        self.assertEqual(merge_heads(split_heads(self.x, 4)), self.x)
