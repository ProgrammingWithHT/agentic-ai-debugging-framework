import unittest

from export.invoices import parse_amount, to_rows


class InvoiceTest(unittest.TestCase):
    def test_amount_with_thousands_separator(self):
        self.assertEqual(parse_amount("1,250.50"), 1250.5)

    def test_rows(self):
        self.assertEqual(to_rows([("A1", "Noor", "99.5")]), ["A1,Noor,99.50"])
