"""Build a static Studio and a separate offline player with embedded license notices."""
import base64
import hashlib
import html
import json
import os
import re
import zipfile
import subprocess
import tomllib
from pathlib import Path

os.chdir(Path(__file__).resolve().parent.parent)
TARGET = "wasm32-unknown-unknown"
RELEASE = json.loads(Path("package.json").read_text())["version"]
if not re.fullmatch(r"\d+\.\d+\.\d+", RELEASE) or f"const release = '{RELEASE}';" not in Path("web/shared.ts").read_text():
    raise ValueError("Studio and package release versions must match")
for manifest in Path("crates").glob("*/Cargo.toml"):
    if tomllib.loads(manifest.read_text())["package"]["version"] != RELEASE:
        raise ValueError(f"Check release version in {manifest}")
RUNTIME = ["shared", "workflow", "charts", "publishing", "playerStorage", "player"]
STUDIO = RUNTIME + [
    "model", "studio", "dataEditor", "structure", "clipboard", "chartEditor", "forms", "sheet",
    "branding", "workflowEditor", "publishingEditor", "home", "authoring", "agentTools", "webmcp", "events",
]


def b64(data):
    return base64.b64encode(data).decode("ascii")


def compile_ts(target, files):
    output = Path("build", target + ".js")
    subprocess.run([
        "node", "node_modules/typescript/bin/tsc", "--strict", "--target", "ES2022",
        "--module", "none", "--outFile", output, *["web/" + f + ".ts" for f in files],
    ], check=True)
    return output.read_text(encoding="utf-8")


def notices():
    packages = json.loads(subprocess.check_output([
        "cargo", "metadata", "--locked", "--format-version", "1", "--filter-platform", TARGET,
    ]))["packages"]
    tree = subprocess.check_output([
        "cargo", "tree", "--locked", "--color", "never", "--prefix", "none",
        "--target", TARGET, "--no-dedupe", "--format", "{p}",
    ], text=True)
    used = {x for x in tree.splitlines() if x and not x.startswith("formspud-")}
    lock = tomllib.loads(Path("Cargo.lock").read_text())["package"]
    checks = {(p["name"], p["version"]): p.get("checksum") for p in lock}
    report = []
    texts = ["FormSpud © 2026 FormSpud contributors\n", Path("LICENSE").read_text().lstrip("\n")]
    for p in packages:
        if not p["source"] or p["name"] + " v" + p["version"] not in used:
            continue
        if p["license"] not in ("MIT OR Apache-2.0", "Unlicense OR MIT", "MIT"):
            raise RuntimeError("License review required for " + p["name"])
        path = Path(p["manifest_path"]).parent / "LICENSE-MIT"
        report.append(dict(name=p["name"], version=p["version"], license=p["license"],
                           selected="MIT", url=p["repository"], sha256=checks[p["name"], p["version"]]))
        texts.extend([p["name"] + " " + p["version"], path.read_text(encoding="utf-8")])
    if len(used) != len(report):
        raise RuntimeError("Unrecognized dependency in target tree")
    Path("audit/crates.json").write_text(json.dumps(report, indent=2) + "\n")
    texts.extend(["Rust standard library", Path("audit/RUST-MIT.txt").read_text()])
    content = "\n".join(texts)
    Path("audit/NOTICES.txt").write_text(content, encoding="utf-8")
    return html.escape(content)


def page(title, css, script, assets, favicon=None):
    assert "</script" not in script.lower()
    digest = b64(hashlib.sha256(script.encode()).digest())
    icon = f'<link rel="icon" type="image/svg+xml" href="data:image/svg+xml;base64,{b64(favicon)}">\n' if favicon else ""
    return f'''<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'sha256-{digest}' 'wasm-unsafe-eval'; img-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
{icon}<title>{title}</title><style>{base}{css}</style></head><body>
<div id="root"></div><div id="preview" hidden></div><dialog id="dialog"></dialog><div id="toast" role="status"></div>
<div id="licenses" hidden>{licenses}</div>{assets}<script>{script}</script></body></html>'''


def embed(key, data):
    return f'<script type="application/octet-stream" id="{key}">{data}</script>'


def build_wasm():
    # Apply remaps to dependencies as well as our crates. Keep both lexical
    # and resolved paths for checkouts and toolchains reached via symlinks.
    home = Path.home()
    roots = {
        home: "/build/home",
        Path.cwd(): "/build/formspud",
        Path(os.environ.get("CARGO_HOME", home / ".cargo")): "/build/cargo",
        Path(os.environ.get("RUSTUP_HOME", home / ".rustup")): "/build/rustup",
        Path(subprocess.check_output(["rustc", "--print", "sysroot"], text=True).strip()): "/build/rust",
    }
    prefixes = {}
    for root, label in roots.items():
        for path in (root.absolute(), root.resolve()):
            if path != path.parent:
                prefixes[str(path)] = label

    # rustc uses the last matching prefix. Cargo's encoded form supports spaces.
    env = os.environ.copy()
    existing = env.get("CARGO_ENCODED_RUSTFLAGS")
    flags = existing.split("\x1f") if existing else env.get("RUSTFLAGS", "").split()
    for prefix in sorted(prefixes, key=len):
        flags.append(f"--remap-path-prefix={prefix}={prefixes[prefix]}")
    env["CARGO_ENCODED_RUSTFLAGS"] = "\x1f".join(flags)
    subprocess.run([
        "cargo", "build", "--locked", "--release", "--target", TARGET, "-p", "formspud-wasm"
    ], check=True, env=env)
    binary = Path("target", TARGET, "release/formspud_wasm.wasm").read_bytes()
    normalized = binary.replace(b"\\", b"/")
    if any(os.fsencode(path).replace(b"\\", b"/") + b"/" in normalized for path in prefixes):
        raise RuntimeError("A local build path remains in WebAssembly. Check the Rust path mappings.")
    return b64(binary)


Path("build").mkdir(exist_ok=True)
Path("dist").mkdir(exist_ok=True)
licenses = notices()
wasm = build_wasm()
base = Path("web/base.css").read_text()


# Place every substitution point before the executable script. The publisher
# replaces only its first occurrence, so the script hash survives re-export.
shell = page("<!--TITLE-->", "", compile_ts("runtime", RUNTIME + ["published"]),
             embed("wasm", "<!--WASM-->") + embed("payload", "<!--DATA-->") + embed("shell", "<!--SHELL-->"))
# Inline the original artwork for both hosted and file:// Studio before hashing the script.
logo = Path("web/favicon.svg").read_bytes()
mark = logo.split(b">", 1)[1].split(b"</svg>")[0]
hero = Path("web/hero.svg").read_bytes().replace(b"<!--MASCOT-->", mark)
script = compile_ts("studio", STUDIO)
script = script.replace("__SPUD_LOGO__", b64(logo)).replace("__SPUD_HERO__", b64(hero))
catalog = json.loads(Path("examples/catalog.json").read_text())
projects = {}
files = {}


def example_html(project, website=False):
    payload = b64(json.dumps({"project": project}, separators=(",", ":")).encode())
    player = shell.replace("<!--DATA-->", payload, 1).replace("<!--WASM-->", wasm, 1)
    player = player.replace("<!--SHELL-->", b64(shell.encode()), 1)
    if website:
        player = player.replace("connect-src 'none'", "connect-src 'self'", 1)
    return player.replace("<!--TITLE-->", html.escape(project["name"]), 1).encode()


# This authenticated example stays outside the static deployment and public catalog.
Path("build/demo").mkdir(exist_ok=True)
book = json.loads(Path("examples/integration/BookROI.formspud.json").read_bytes())
Path("build/demo/BookROI.html").write_bytes(example_html(book, website=True))
for entry in catalog:
    key, stem = entry["id"], entry["file"]
    if not re.fullmatch("[a-z0-9-]+", key) or not re.fullmatch("[A-Za-z0-9-]+", stem) or key in projects:
        raise ValueError("Invalid or duplicate catalog entry")
    if (not isinstance(entry.get("version"), int) or entry["version"] < 1
            or entry.get("level") not in ("Beginner", "Intermediate", "Advanced")
            or not all(isinstance(entry.get(k), str) and entry[k] for k in ("name", "category", "description"))
            or not isinstance(entry.get("tags"), list)
            or not all(isinstance(tag, str) for tag in entry["tags"])
            or len(entry.get("rows", [])) != 3
            or not all(isinstance(row, list) and len(row) == 2 and all(isinstance(v, str) for v in row)
                       for row in entry["rows"])):
        raise ValueError(f"Invalid template metadata for {key}")
    project = json.loads(Path(f"examples/{stem}.formspud.json").read_bytes())
    if not project.get("formspudVersion"):
        raise ValueError(f"Unversioned project in catalog: {stem}")
    if project.get("publishing", {}).get("mode", "local") != "local":
        raise ValueError(f"{key} requests external storage")
    if any(w["delivery"]["kind"] != "Download" for w in project.get("workflows", [])):
        raise ValueError(f"{key} includes an external destination")
    projects[key] = project
    if stem in ("Survey", "HouseEstimator"):
        Path(f"examples/{stem}.html").write_bytes(example_html(project))
    files[f"examples/{stem}.formspud.json"] = json.dumps(project, separators=(",", ":")).encode()
files["examples/catalog.json"] = json.dumps(catalog).encode()


def studio(hosted):
    included = catalog[:2] if hosted else catalog
    stock = {item["id"]: projects[item["id"]] for item in included}
    library = json.dumps(dict(hosted=hosted, catalog=included, projects=stock), separators=(",", ":"))
    css = Path("web/studio.css").read_text() + Path("web/home.css").read_text()
    result = page("FormSpud · Build apps with spreadsheet skills", css, script,
                  embed("library", b64(library.encode())) + embed("wasm", wasm) + embed("shell", b64(shell.encode())) +
                  embed("sdk-file", b64(Path("web/formspud.js").read_bytes())) +
                  embed("api-guide", b64(Path("docs/integration.md").read_bytes())) +
                  embed("agent-guide", b64(Path("docs/webmcp.md").read_bytes())),
                  favicon=logo)
    result = result.replace("<title>", '<meta name="theme-color" content="#101d38">'
                            '<meta name="description" content="Build calculators, estimators, and business apps '
                            'with spreadsheet formulas and lookup tables. Publish a single HTML file that works '
                            'offline. Free and open source."><title>', 1)
    if hosted:
        result = result.replace("connect-src 'none'", "connect-src 'self'", 1)
    return result.encode()


offline = studio(False)
Path("dist/index.html").write_bytes(offline)
files["index.html"] = studio(True)
files["downloads/FormSpud-Studio.html"] = offline
files["downloads/formspud.js"] = Path("web/formspud.js").read_bytes()
files["_headers"] = Path("web/_headers").read_bytes()
files["robots.txt"] = Path("web/robots.txt").read_bytes()
directory = Path("build/site")
# Wrangler uploads the entire directory. Never silently include stale templates,
# local files or symlinks, and leave unexpected files intact for review.
if directory.is_symlink():
    raise ValueError("The public directory must not be a symlink")
for path in directory.rglob("*"):
    if path.is_symlink() or (not path.is_dir() and path.relative_to(directory).as_posix() not in files):
        raise ValueError(f"Unexpected file in public directory: {path}. Move it out before building.")
with zipfile.ZipFile("build/FormSpud-site.zip", "w", zipfile.ZIP_DEFLATED) as bundle:
    for name, content in files.items():
        target = directory / name
        target.parent.mkdir(exist_ok=True, parents=True)
        target.write_bytes(content)
        bundle.writestr(zipfile.ZipInfo(name), content, compress_type=zipfile.ZIP_DEFLATED)
print("Portable Studio:", len(offline), "bytes. Static deployment: build/FormSpud-site.zip")
