"""Builds a self-contained copy of the site for sandboxed hubs (no network, no ES module imports).

    python3 tools/build_standalone.py [OUT_DIR] [--view-code[=HUB_URL]]      # default: dist/standalone

- js/*.js are bundled into a single app.js (esbuild via npx);
- each data/<name>.json becomes data/<name>.js, gzip-compressed and base64-encoded into window.FRCIV_GZ
  (unpacked by getJSON in data.js with the browser's DecompressionStream): ~5 MB instead of ~16 MB;
- index.html loads the data scripts, then app.js. CSS is copied as is.
"""
import base64, gzip, json, re, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "web"
args = [a for a in sys.argv[1:] if not a.startswith("--")]
OUT = Path(args[0]) if args else ROOT / "dist" / "standalone"
# --view-code[=URL]: for hubs that do not pass "#…" to the page; Partager then gives the URL plus a view code
VIEW_CODE = next((a.partition("=")[2] or "" for a in sys.argv[1:] if a.startswith("--view-code")), None)
ESBUILD = "esbuild@0.24.0"

if OUT.exists():
    shutil.rmtree(OUT)
(OUT / "data").mkdir(parents=True)
(OUT / "css").mkdir()
shutil.copy(WEB / "css" / "style.css", OUT / "css" / "style.css")

subprocess.run(["npx", "--yes", ESBUILD, str(WEB / "js" / "main.js"), "--bundle", "--format=esm",
                "--target=es2022", "--minify", "--legal-comments=none", f"--outfile={OUT / 'app.js'}"], check=True)

names = sorted(p.stem for p in (WEB / "data").glob("*.json"))
for n in names:
    data = (WEB / "data" / f"{n}.json").read_text(encoding="utf-8")
    json.loads(data)  # fail early on a broken file
    packed = base64.b64encode(gzip.compress(data.encode("utf-8"), compresslevel=9, mtime=0)).decode("ascii")
    (OUT / "data" / f"{n}.js").write_text(f'(globalThis.FRCIV_GZ ||= {{}})["{n}"] = "{packed}";\n', encoding="utf-8")

page = (WEB / "index.html").read_text(encoding="utf-8")
tags = "\n".join(f'  <script src="data/{n}.js"></script>' for n in names)
page, k = re.subn(r'\s*<script type="module" src="js/main.js"></script>',
                  "\n" + tags + '\n  <script type="module" src="app.js"></script>', page)
assert k == 1, "main.js script tag not found"
if VIEW_CODE is not None:
    page = page.replace('<link rel="stylesheet" href="css/style.css">',
                        f'<meta name="frciv-view-code" content="{VIEW_CODE}">\n  <link rel="stylesheet" href="css/style.css">', 1)
    assert "frciv-view-code" in page
(OUT / "index.html").write_text(page, encoding="utf-8")

total = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
big = max((p.stat().st_size, p.name) for p in OUT.rglob("*") if p.is_file())
print(f"{OUT} : {sum(1 for p in OUT.rglob('*') if p.is_file())} fichiers, {total / 1e6:.1f} Mo, plus gros {big[1]} {big[0] / 1e6:.1f} Mo")
