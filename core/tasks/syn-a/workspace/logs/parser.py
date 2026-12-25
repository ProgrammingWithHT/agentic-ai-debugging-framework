"""Parse access-log lines such as: 10.0.0.7 GET /health 200 12ms"""
import re

LINE = re.compile(
    r"(?P<ip>\d+\.\d+\.\d+\.\d+)\s+"
    r"(?P<method>[A-Z]+)\s+"
    r"(?P<path>\S+)\s+"
    r"(?P<status>\d{3})\s+"
    r"(?P<ms>\d+)ms"


def parse(line):
    """Return the fields of one line, or None when it does not match."""
    match = LINE.fullmatch(line.strip())
    if match is None:
        return None
    fields = match.groupdict()
    fields["status"] = int(fields["status"])
    fields["ms"] = int(fields["ms"])
    return fields


def slow(lines, limit_ms):
    """Paths that took longer than `limit_ms`, slowest first."""
    hits = [entry for entry in map(parse, lines) if entry and entry["ms"] > limit_ms]
    return [entry["path"] for entry in sorted(hits, key=lambda e: -e["ms"])]
