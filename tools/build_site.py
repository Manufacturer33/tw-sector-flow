"""
Build the pure-static GitHub Pages bundle into ./site.

Usage:
  python3 tools/build_site.py
"""

from __future__ import annotations

import json
import os
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATIC = os.path.join(ROOT, "static")
SITE = os.path.join(ROOT, "site")
DATA_SRC = os.path.join(ROOT, "data", "sector_flow.json")
ASSETS = ["app.js", "style.css", "api-shim.js", "favicon.svg", "favicon.png", "apple-touch-icon.png"]


def main() -> None:
    if not os.path.exists(DATA_SRC):
        raise FileNotFoundError(f"{DATA_SRC} missing. Run src/fetcher.py && src/analyzer.py first.")

    if os.path.isdir(SITE):
        shutil.rmtree(SITE)
    os.makedirs(os.path.join(SITE, "data"), exist_ok=True)

    for name in ASSETS:
        src = os.path.join(STATIC, name)
        if os.path.exists(src):
            shutil.copy2(src, os.path.join(SITE, name))

    with open(os.path.join(STATIC, "index.html"), encoding="utf-8") as f:
        html = f.read()
    html = html.replace('"/static/', '"')
    shim_tag = '<script src="api-shim.js"></script>\n  <script src="app.js"></script>'
    assert '<script src="app.js"></script>' in html, "app.js script tag not found in static/index.html"
    html = html.replace('<script src="app.js"></script>', shim_tag, 1)
    with open(os.path.join(SITE, "index.html"), "w", encoding="utf-8") as f:
        f.write(html)

    with open(DATA_SRC, encoding="utf-8") as f:
        payload = json.load(f)
    dst_json = os.path.join(SITE, "data", "sector_flow.json")
    with open(dst_json, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    open(os.path.join(SITE, ".nojekyll"), "w").close()
    sz_mb = os.path.getsize(dst_json) / 1e6
    meta = payload.get("meta", {})
    print(
        f"site/ built: {meta.get('sector_count')} sectors, {meta.get('stock_count')} stocks, "
        f"latest_date={meta.get('latest_date')}, data={sz_mb:.2f} MB"
    )


if __name__ == "__main__":
    main()
