"""Decide whether a newer release is available."""
from distutils.version import LooseVersion


def newest(versions):
    """Return the highest version string in `versions`."""
    if not versions:
        raise ValueError("no versions given")
    return max(versions, key=LooseVersion)


def needs_update(installed, available):
    """True when `available` holds something newer than `installed`."""
    return LooseVersion(newest(available)) > LooseVersion(installed)
