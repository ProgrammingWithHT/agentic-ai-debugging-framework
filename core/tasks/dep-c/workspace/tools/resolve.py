"""Check the pins in requirements.txt against the package index."""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).parent.parent


class ConflictError(RuntimeError):
    """Two packages cannot be installed together."""


def as_tuple(version):
    return tuple(int(part) for part in version.split("."))


def allows(rule, version):
    """allows('>=3.0,<4.0', '3.1') -> True"""
    checks = {
        ">=": lambda a, b: a >= b,
        "<=": lambda a, b: a <= b,
        "==": lambda a, b: a == b,
        ">": lambda a, b: a > b,
        "<": lambda a, b: a < b,
    }
    for part in rule.split(","):
        operator, bound = re.fullmatch(r"(>=|<=|==|>|<)([\d.]+)", part).groups()
        if not checks[operator](as_tuple(version), as_tuple(bound)):
            return False
    return True


def read_pins(path=ROOT / "requirements.txt"):
    lines = [line.strip() for line in path.read_text().splitlines()]
    return dict(line.split("==") for line in lines if line and not line.startswith("#"))


def check(pins=None):
    """Raise ConflictError when a pin breaks another package's rule."""
    pins = pins or read_pins()
    index = json.loads((ROOT / "tools" / "index.json").read_text())
    for name, version in pins.items():
        if version not in index.get(name, {}):
            raise ConflictError(f"{name}=={version} does not exist in the index")
        for need in index[name][version]:
            other, rule = re.fullmatch(r"([a-z]+)(.+)", need).groups()
            if not allows(rule, pins[other]):
                raise ConflictError(
                    f"{name} {version} needs {other}{rule}, but requirements.txt pins "
                    f"{other}=={pins[other]}"
                )
    return pins
