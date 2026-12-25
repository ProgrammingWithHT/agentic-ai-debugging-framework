from app.settings import load

DEFAULTS = {"port": 8000, "db": {"host": "localhost", "pool": 5}}


def start(overrides=None):
    settings = load(DEFAULTS, overrides or {})
    return f"listening on {settings['port']}, database {settings['db']['host']}"
