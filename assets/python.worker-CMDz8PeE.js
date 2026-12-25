var e=class{#e;constructor(e){e.runPython(`"""Runs inside the Python sandbox.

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
    lines = [f"{f['path']}:{f['line']} in {f['name']}\\n    {f['code']}" for f in frames]
    return {
        "type": kind,
        "message": message[:OUTPUT_LIMIT],
        "frames": frames,
        "trace": "\\n".join([*lines, f"{kind}: {message}"])[:OUTPUT_LIMIT],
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
`),this.#e=e.globals.get(`run`)}check(e,t=[`tests`]){return JSON.parse(this.#e(JSON.stringify({files:e,dirs:t})))}};const t=Uint32Array.from({length:256},(e,t)=>{let n=t;for(let e=0;e<8;e++)n=n&1?0xedb88320^n>>>1:n>>>1;return n>>>0});function n(e){let n=0xffffffff;for(let r=0;r<e.length;r++)n=t[(n^e[r])&255]^n>>>8;return(n^0xffffffff)>>>0}const r=e=>self.postMessage(e);let i=null;async function a(t){{let e=t,n=await(await fetch(`${t}sizes.json`)).json(),i=n[`pyodide.asm.wasm`]+n[`stdlib.json`],a=self.fetch.bind(self),o=0,s=0;self.fetch=async(t,n)=>{let c=await a(t,n),l=typeof t==`string`?t:t instanceof URL?t.href:t.url;if(!c.ok||!c.body||!l.startsWith(e)||!/\.(wasm|json)$/.test(l))return c;let u=c.body.pipeThrough(new TransformStream({transform(e,t){o+=e.length;let n=Math.min(1,o/i);n-s>.01&&r({type:`progress`,share:s=n}),t.enqueue(e)}}));return new Response(u,{status:c.status,headers:c.headers})}}let[a,s]=await Promise.all([import(
/* @vite-ignore */
`${t}pyodide.mjs`),fetch(`${t}stdlib.json`).then(e=>e.json())]),c=URL.createObjectURL(function(e){let t=new TextEncoder,r=[],i=[],a=0,o=(e,t,n)=>{let r=new Uint8Array(t),i=new DataView(r.buffer);i.setUint32(0,e,!0);for(let[e,t,r]of n)r===2?i.setUint16(e,t,!0):i.setUint32(e,t,!0);return r};for(let[s,c]of Object.entries(e)){let[e,l]=[t.encode(s),t.encode(c)],[u,d]=[n(l),l.length];r.push(o(67324752,30,[[4,20,2],[6,2048,2],[12,22561,2],[14,u,4],[18,d,4],[22,d,4],[26,e.length,2]]),e,l),i.push(o(33639248,46,[[4,20,2],[6,20,2],[8,2048,2],[14,22561,2],[16,u,4],[20,d,4],[24,d,4],[28,e.length,2],[42,a,4]]),e),a+=30+e.length+d}let s=i.reduce((e,t)=>e+t.length,0),c=Object.keys(e).length,l=o(0x6054b50,22,[[8,c,2],[10,c,2],[12,s,4],[16,a,4]]);return new Blob([...r,...i,l],{type:`application/zip`})}(s)),l=await a.loadPyodide({indexURL:t,stdLibURL:c,jsglobals:Object.create(null)});URL.revokeObjectURL(c),l.runPython(o),i=new e(l),function(){for(let e of[`fetch`,`XMLHttpRequest`,`WebSocket`,`EventSource`,`WebTransport`,`BroadcastChannel`,`Worker`,`indexedDB`,`caches`,`importScripts`])for(let t=self;t;t=Object.getPrototypeOf(t))Object.hasOwn(t,e)&&Object.defineProperty(t,e,{value:void 0,configurable:!1});for(let e of[function(){},async function(){},function*(){},async function*(){}])Object.defineProperty(Object.getPrototypeOf(e),"constructor",{value:void 0,configurable:!1})}()}const o=`
import sys
for name in ("pyodide_js", "pyodide.http", "pyodide.code", "pyodide_http"):
    sys.modules[name] = None
import pyodide
for name in ("http", "code"):
    pyodide.__dict__.pop(name, None)
`;self.onmessage=async({data:e})=>{if(e.type===`start`)try{await a(e.base),r({type:`ready`})}catch(e){r({type:`failed`,message:e instanceof Error?e.message:String(e)})}else try{r({type:`report`,id:e.id,report:i.check(e.files,e.dirs)})}catch(t){r({type:`error`,id:e.id,message:t instanceof Error?t.message:String(t)})}};