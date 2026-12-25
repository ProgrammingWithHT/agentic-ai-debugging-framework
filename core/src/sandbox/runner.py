"""Runs inside the Python sandbox.

Writes a workspace to the sandbox's own disk, compiles it, runs its unittest
checks and returns a JSON report. Nothing here can reach the user's machine.
"""
import contextlib
import importlib
import io
import json
import linecache
import os
import shutil
import sys
import time
import traceback
import unittest

ROOT = "/workspace"
OUTPUT_LIMIT = 4000
sys.dont_write_bytecode = True


def _write(files):
    shutil.rmtree(ROOT, ignore_errors=True)
    os.makedirs(ROOT)
    for path, text in files.items():
        target = os.path.normpath(os.path.join(ROOT, path))
        if not target.startswith(ROOT + "/"):
            raise ValueError(f"{path} is outside the workspace")
        os.makedirs(os.path.dirname(target), exist_ok=True)
        with open(target, "w", encoding="utf-8") as handle:
            handle.write(text)


def _forget():
    """Drop modules from the last run, so that edited files are read again."""
    for name, module in list(sys.modules.items()):
        places = [getattr(module, "__file__", None) or ""]
        with contextlib.suppress(Exception):
            places += [str(place) for place in getattr(module, "__path__", [])]
        if any(place.startswith(ROOT) for place in places):
            del sys.modules[name]
    importlib.invalidate_caches()
    linecache.clearcache()


def _short(path):
    return path[len(ROOT) + 1:] if path.startswith(ROOT + "/") else path


def _describe(error):
    frames = [
        {"path": _short(f.filename), "line": f.lineno or 0, "name": f.name, "code": f.line or ""}
        for f in traceback.extract_tb(error.__traceback__)
        if f.filename.startswith(ROOT + "/")
    ]
    if isinstance(error, SyntaxError) and (error.filename or "").startswith(ROOT + "/"):
        frames.append(
            {
                "path": _short(error.filename),
                "line": error.lineno or 0,
                "name": "<module>",
                "code": (error.text or "").strip(),
            }
        )
    message = error.msg if isinstance(error, SyntaxError) else str(error)
    kind = type(error).__name__
    lines = [f"{f['path']}:{f['line']} in {f['name']}\n    {f['code']}" for f in frames]
    return {
        "type": kind,
        "message": message[:OUTPUT_LIMIT],
        "frames": frames,
        "trace": "\n".join([*lines, f"{kind}: {message}"])[:OUTPUT_LIMIT],
    }


def _syntax(files):
    problems = []
    for path, text in sorted(files.items()):
        if path.endswith(".py"):
            try:
                compile(text, f"{ROOT}/{path}", "exec")
            except SyntaxError as error:
                problems.append(
                    {
                        "path": path,
                        "line": error.lineno or 0,
                        "column": error.offset or 0,
                        "type": type(error).__name__,
                        "message": error.msg,
                    }
                )
    return problems


class _Report(unittest.TestResult):
    def __init__(self):
        super().__init__()
        self.rows = []

    def _add(self, test, status, error=None):
        parts = test.id().split(".")
        self.rows.append(
            {
                "id": test.id(),
                "module": ".".join(parts[:-2]),
                "name": parts[-1].removeprefix("test_").replace("_", " "),
                "status": status,
                "error": _describe(error[1]) if error else None,
            }
        )

    def addSuccess(self, test):
        self._add(test, "pass")

    def addFailure(self, test, err):
        self._add(test, "fail", err)

    def addError(self, test, err):
        self._add(test, "error", err)

    def addSkip(self, test, reason):
        self._add(test, "pass")


def run(payload):
    """payload: {"files": {path: text}, "dirs": ["tests"]} -> JSON report"""
    request = json.loads(payload)
    files, dirs = request["files"], request.get("dirs") or ["tests"]
    started = time.perf_counter()
    _write(files)
    _forget()
    report, output = _Report(), io.StringIO()
    paths = [ROOT, f"{ROOT}/site-packages"]
    sys.path[:0] = paths
    here = os.getcwd()
    os.chdir(ROOT)
    try:
        with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
            for path in sorted(files):
                folder, _, name = path.rpartition("/")
                if folder not in dirs or not name.startswith("test_") or not name.endswith(".py"):
                    continue
                module = path[:-3].replace("/", ".")
                try:
                    loaded = importlib.import_module(module)
                except BaseException as error:  # a check file may fail in any way
                    report.rows.append(
                        {
                            "id": f"{module}:load",
                            "module": module,
                            "name": f"{path} loads",
                            "status": "error",
                            "error": _describe(error),
                        }
                    )
                    continue
                unittest.defaultTestLoader.loadTestsFromModule(loaded).run(report)
    finally:
        os.chdir(here)
        for path in paths:
            with contextlib.suppress(ValueError):
                sys.path.remove(path)
    return json.dumps(
        {
            "tests": report.rows,
            "syntax": _syntax(files),
            "output": output.getvalue()[:OUTPUT_LIMIT],
            "seconds": round(time.perf_counter() - started, 3),
        }
    )
