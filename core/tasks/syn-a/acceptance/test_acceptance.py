import unittest

from logs.parser import parse, slow


class Acceptance(unittest.TestCase):
    def test_query_strings(self):
        self.assertEqual(parse("1.2.3.4 POST /pay?id=9 502 1500ms")["ms"], 1500)

    def test_order(self):
        lines = ["1.1.1.1 GET /a 200 600ms", "1.1.1.1 GET /b 200 900ms", "noise"]
        self.assertEqual(slow(lines, 500), ["/b", "/a"])
