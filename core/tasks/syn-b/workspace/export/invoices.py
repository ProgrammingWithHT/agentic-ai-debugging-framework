"""Write invoices as CSV rows."""


def parse_amount(text):
    """'1,250.50' becomes 1250.5. Text that is not a number becomes None."""
    try:
        return float(text.replace(",", ""))
    except ValueError, err:
        print "skipped amount %r: %s" % (text, err)
        return None


def to_rows(invoices):
    """One row for each invoice whose amount can be read."""
    rows = []
    for number, customer, amount in invoices:
        value = parse_amount(amount)
        if value is None:
            continue
        rows.append("%s,%s,%.2f" % (number, customer, value))
    return rows
