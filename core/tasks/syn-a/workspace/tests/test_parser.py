import unittest

from logs.parser import parse, slow


class ParserTest(unittest.TestCase):
    def test_parses_a_line(self):
        entry = parse("10.0.0.7 GET /health 200 12ms")
        self.assertEqual((entry["path"], entry["status"], entry["ms"]), ("/health", 200, 12))

    def test_ignores_other_text(self):
        self.assertIsNone(parse("server restarted"))

    def test_slow_paths(self):
        lines = ["10.0.0.7 GET /a 200 900ms", "10.0.0.7 GET /b 200 20ms"]
        self.assertEqual(slow(lines, 500), ["/a"])
