"""
Local FastAPI server for tw-sector-flow (port 8090).

Provides 1:1 parity with static/api-shim.js on GitHub Pages:
  - GET /             -> static/index.html
  - GET /static/*     -> static assets
  - GET /api/health   -> freshness & summary metadata
  - GET /api/data     -> full data/sector_flow.json (gzip supported)
"""

from __future__ import annotations

import json
import os
from fastapi import FastAPI, HTTPException
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
STATIC_DIR = os.path.join(BASE_DIR, "static")
DATA_PATH = os.path.join(BASE_DIR, "data", "sector_flow.json")

app = FastAPI(title="台股細產業資金流向追蹤平台", version="1.0.0")
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

_CACHE: dict = {"mtime": 0.0, "meta": None, "raw_bytes": None}


def _load_data_cache() -> None:
    if not os.path.exists(DATA_PATH):
        raise HTTPException(status_code=503, detail="data/sector_flow.json not found. Run src/fetcher.py && src/analyzer.py.")
    mtime = os.path.getmtime(DATA_PATH)
    if _CACHE["mtime"] != mtime or _CACHE["meta"] is None:
        with open(DATA_PATH, "rb") as f:
            raw = f.read()
        parsed = json.loads(raw.decode("utf-8"))
        _CACHE["mtime"] = mtime
        _CACHE["meta"] = parsed.get("meta", {})
        _CACHE["raw_bytes"] = raw


@app.get("/")
def index():
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


@app.get("/api/health")
def health():
    _load_data_cache()
    m = _CACHE["meta"]
    return {
        "ok": True,
        "latest_date": m.get("latest_date"),
        "stock_count": m.get("stock_count"),
        "sector_count": m.get("sector_count"),
        "geju_ym": m.get("geju_ym"),
        "geju_yq": m.get("geju_yq"),
        "generated_at": m.get("generated_at"),
    }


@app.get("/api/data")
def get_data():
    _load_data_cache()
    from fastapi.responses import Response

    return Response(
        content=_CACHE["raw_bytes"],
        media_type="application/json; charset=utf-8",
        headers={"Cache-Control": "no-cache"},
    )


if __name__ == "__main__":
    import uvicorn

    port = int(os.environ.get("PORT", "8090"))
    uvicorn.run(app, host="0.0.0.0", port=port)
