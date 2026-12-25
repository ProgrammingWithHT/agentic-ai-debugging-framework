import unittest
from collections import OrderedDict
from types import MappingProxyType

from app.settings import load, merge


class Acceptance(unittest.TestCase):
    def test_read_only_mappings_are_merged_too(self):
        merged = merge({"db": MappingProxyType({"host": "a", "pool": 5})},
                       {"db": MappingProxyType({"host": "b"})})
        self.assertEqual(dict(merged["db"]), {"host": "b", "pool": 5})

    def test_three_layers(self):
        merged = load({"a": 1, "n": {"x": 1}}, {"n": {"y": 2}}, {"a": 3, "n": {"x": 9}})
        self.assertEqual(merged, OrderedDict(a=3, n={"x": 9, "y": 2}))

    def test_defaults_are_not_changed(self):
        defaults = {"db": {"host": "a"}}
        load(defaults, {"db": {"host": "b"}})
        self.assertEqual(defaults, {"db": {"host": "a"}})
