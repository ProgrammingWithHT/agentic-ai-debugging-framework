"""Layered settings: defaults first, then each environment's overrides."""
from collections import Mapping, OrderedDict


def merge(base, override):
    """Merge two settings trees. Values in `override` win."""
    merged = OrderedDict(base)
    for key, value in override.items():
        if isinstance(value, Mapping) and isinstance(merged.get(key), Mapping):
            merged[key] = merge(merged[key], value)
        else:
            merged[key] = value
    return merged


def load(defaults, *layers):
    """Apply every layer to the defaults, left to right."""
    settings = OrderedDict(defaults)
    for layer in layers:
        settings = merge(settings, layer)
    return settings
