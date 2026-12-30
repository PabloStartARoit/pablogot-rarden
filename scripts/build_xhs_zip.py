"""Package PABLOGOT RARDEN as zip(s) for the Xiaohongshu mini-tool uploader.

Output (in f:\\游戏\\):
  PABLOGOT_RARDEN_xhs_safe.zip  - html/css/js/png/webp/json only (no mp3)
  PABLOGOT_RARDEN_xhs_music.zip - same + assets/bgm.mp3 (only if the platform accepts mp3)
"""
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT.parent
DIST = ROOT / "dist-xhs"

npx = shutil.which("npx") or "npx.cmd"
subprocess.run([npx, "vite", "build", "--config", "vite.config.xhs.ts"], cwd=ROOT, check=True)

html_path = DIST / "index.html"
html = html_path.read_text(encoding="utf-8")
html = re.sub(r'<script type="module"[^>]*src="([^"]+)"[^>]*></script>', r'', html)
html = re.sub(r'\s+crossorigin', '', html)
html = html.replace("</body>", '    <script src="./assets/game.js" defer></script>\n  </body>')
html_path.write_text(html, encoding="utf-8")

for stray in ["sprites.json"]:
    p = DIST / "assets" / stray
    if p.exists():
        p.unlink()  # sprite metadata is compiled into game.js; no runtime fetch needed

ALLOWED = {".html", ".css", ".js", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".woff", ".woff2", ".json"}


def build_zip(name: str, with_mp3: bool):
    zpath = OUT / name
    if zpath.exists():
        zpath.unlink()
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        for f in sorted(DIST.rglob("*")):
            if not f.is_file() or f.name.startswith("."):
                continue
            ext = f.suffix.lower()
            if ext == ".mp3":
                if not with_mp3:
                    continue
            elif ext not in ALLOWED:
                print("skip (type not allowed):", f.name)
                continue
            z.write(f, f.relative_to(DIST).as_posix())
    print(name, round(zpath.stat().st_size / 1048576, 2), "MB")
    with zipfile.ZipFile(zpath) as z:
        for i in z.infolist():
            print("  ", i.filename, i.file_size)


build_zip("PABLOGOT_RARDEN_xhs_safe.zip", False)
build_zip("PABLOGOT_RARDEN_xhs_music.zip", True)

js = (DIST / "assets" / "game.js").read_text(encoding="utf-8")
print("fetch( occurrences in game.js:", len(re.findall(r"fetch\(", js)))
print("XMLHttpRequest occurrences:", len(re.findall(r"XMLHttpRequest", js)))
print("index.html script tags:", re.findall(r"<script[^>]*>", html_path.read_text(encoding="utf-8")))
