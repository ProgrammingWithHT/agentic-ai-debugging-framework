import unittest

from service.boot import boot
from tools.resolve import check


class RequirementsTest(unittest.TestCase):
    def test_pins_fit_together(self):
        check()

    def test_service_boots(self):
        self.assertTrue(boot().startswith("ready with"))
