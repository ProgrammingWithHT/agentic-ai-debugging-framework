from tools.resolve import check


def boot():
    """Start the report service once its packages fit together."""
    pins = check()
    return "ready with " + ", ".join(f"{name} {version}" for name, version in pins.items())
