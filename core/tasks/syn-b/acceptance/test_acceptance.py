import contextlib
import io
import unittest

from export.invoices import parse_amount, to_rows


class Acceptance(unittest.TestCase):
    def test_unreadable_amount_is_skipped(self):
        with contextlib.redirect_stdout(io.StringIO()) as out:
            rows = to_rows([("A1", "Noor", "n/a"), ("A2", "Ali", "5")])
        self.assertEqual(rows, ["A2,Ali,5.00"])
        self.assertIn("skipped amount 'n/a'", out.getvalue())

    def test_bad_text_becomes_none(self):
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertIsNone(parse_amount("twelve"))
