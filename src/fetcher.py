"""
Daily market & 《格局》 data fetcher for tw-sector-flow.

Sources:
  1. 《格局》 snapshot: https://manufacturer33.github.io/tw-six-indicators/data/scored_market.json
     (fallback to local sibling repo / cached data/geju_snapshot.json)
  2. Official TWSE MI_INDEX daily closing batch (exact TradeValue & ClosingPrice):
     https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date=YYYYMMDD&type=ALLBUT0999&response=json
  3. Official TPEx MIS latest closing snapshot (70 codes/batch):
     https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch=otc_...
  4. 60-trading-day OHLCV & turnover backfill:
     - Fast daily incremental mode (default when data/sector_flow.json is <= 4 calendar days behind):
       seeds prior daily bars from data/sector_flow.json and overlays MI_INDEX + MIS in ~5s.
     - Full mode (--full or initial seed): Yahoo Finance v8 chart API (.TW/.TWO, range=3mo)
       strictly using User-Agent: Mozilla/5.0 alternating query1/query2 hosts.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import json
import os
import re
import sqlite3
import time
from collections import Counter
from typing import Dict, List, Optional, Tuple

import requests

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "sector_flow.db")
SECTOR_JSON_PATH = os.path.join(DATA_DIR, "sector_flow.json")
GEJU_CACHE_PATH = os.path.join(DATA_DIR, "geju_snapshot.json")
LOCAL_GEJU_PATH = "/home/antigravity/Manufacturer33/tw-six-indicators/site/data/scored_market.json"
REMOTE_GEJU_URL = "https://manufacturer33.github.io/tw-six-indicators/data/scored_market.json"

TW_TZ = dt.timezone(dt.timedelta(hours=8))
# IMPORTANT: Yahoo Finance CDN returns HTTP 429 for bare Chrome/131 UA without browser cookies;
# Mozilla/5.0 consistently returns HTTP 200 on both query1 and query2 hosts.
YAHOO_HEADERS = {"User-Agent": "Mozilla/5.0"}
OFFICIAL_HEADERS = {
    "User-Agent": "Mozilla/5.0",
    "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.8",
}

FINANCIAL_CODES_FALLBACK = {"金融保險業", "金融業", "金控", "銀行業", "證券期貨業", "保險業"}


def _parse_num(val) -> Optional[float]:
    if val is None:
        return None
    s = str(val).strip().replace(",", "").replace(" ", "")
    if s in ("", "-", "--", "---", "N/A", "NA", "null", "None"):
        return None
    try:
        return float(s)
    except ValueError:
        return None


def _parse_roc_date(raw: str) -> Optional[str]:
    s = str(raw or "").strip()
    if len(s) == 7 and s.isdigit():
        yr = int(s[:3]) + 1911
        return f"{yr:04d}-{s[3:5]}-{s[5:7]}"
    if len(s) == 6 and s.isdigit():
        yr = int(s[:2]) + 1911
        return f"{yr:04d}-{s[2:4]}-{s[4:6]}"
    if len(s) == 8 and s.isdigit():
        return f"{s[:4]}-{s[4:6]}-{s[6:8]}"
    return None


def init_db(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        PRAGMA journal_mode=WAL;
        CREATE TABLE IF NOT EXISTS meta (
            key TEXT PRIMARY KEY,
            value TEXT
        );
        CREATE TABLE IF NOT EXISTS stocks (
            stock_id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            market TEXT NOT NULL,
            industry TEXT NOT NULL,
            is_financial INTEGER NOT NULL DEFAULT 0,
            geju_json TEXT
        );
        CREATE TABLE IF NOT EXISTS daily_bars (
            stock_id TEXT NOT NULL,
            date TEXT NOT NULL,
            close REAL,
            volume REAL,
            turn_m REAL,
            source TEXT,
            PRIMARY KEY (stock_id, date)
        );
        CREATE INDEX IF NOT EXISTS idx_daily_bars_date ON daily_bars(date);
        """
    )


def load_geju_snapshot() -> dict:
    session = requests.Session()
    session.headers.update(OFFICIAL_HEADERS)
    # 1. Try live GitHub Pages JSON first
    try:
        r = session.get(REMOTE_GEJU_URL, timeout=25)
        r.raise_for_status()
        data = r.json()
        if isinstance(data.get("stocks"), list) and len(data["stocks"]) >= 1000:
            os.makedirs(DATA_DIR, exist_ok=True)
            with open(GEJU_CACHE_PATH, "w", encoding="utf-8") as f:
                json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
            print(
                f"[fetcher] Loaded 《格局》 snapshot from remote Pages: {len(data['stocks'])} stocks "
                f"(ym={data.get('latest_ym')}, yq={data.get('latest_yq')})",
                flush=True,
            )
            return data
    except Exception as exc:
        print(f"[warn] Remote 《格局》 snapshot unavailable: {exc}", flush=True)

    # 2. Fallback to local sibling repo
    if os.path.exists(LOCAL_GEJU_PATH):
        with open(LOCAL_GEJU_PATH, encoding="utf-8") as f:
            data = json.load(f)
        print(
            f"[fetcher] Loaded 《格局》 snapshot from local repo: {len(data.get('stocks', []))} stocks",
            flush=True,
        )
        return data

    # 3. Fallback to cached snapshot
    if os.path.exists(GEJU_CACHE_PATH):
        with open(GEJU_CACHE_PATH, encoding="utf-8") as f:
            data = json.load(f)
        print(f"[fetcher] Loaded 《格局》 snapshot from local cache: {len(data.get('stocks', []))} stocks", flush=True)
        return data

    raise RuntimeError("Unable to load 《格局》 scored_market.json from remote, sibling repo, or cache.")


def _compact_horizon(h: Optional[dict]) -> Optional[dict]:
    if not isinstance(h, dict):
        return None
    tl = h.get("target_low")
    tm = h.get("target_mid")
    th = h.get("target_high")
    eps = h.get("est_eps")
    conf = h.get("confidence") or "NA"
    if tl is None and tm is None and th is None and eps is None:
        return None
    return {
        "y": h.get("year"),
        "eps": round(float(eps), 2) if eps is not None else None,
        "l": round(float(tl), 2) if tl is not None else None,
        "m": round(float(tm), 2) if tm is not None else None,
        "h": round(float(th), 2) if th is not None else None,
        "cf": conf,
        "tw": bool(h.get("trough_pe_warning", False)),
    }


def _compact_geju(st: dict) -> dict:
    v = st.get("valuation") or {}
    ch = _compact_horizon(v.get("curr_horizon"))
    nh = _compact_horizon(v.get("next_horizon"))
    return {
        "sc": round(float(st["avg_score"]), 2) if st.get("avg_score") is not None else None,
        "inv": bool(st.get("investable", False)),
        "strict": bool(st.get("investable_strict", False)),
        "st": st.get("status") or "",
        "cf": v.get("confidence") or "NA",
        "ch": ch,
        "nh": nh,
    }


def fetch_twse_mi_index_latest(session: requests.Session) -> Tuple[Optional[str], Dict[str, dict]]:
    """Walk backward up to 7 calendar days to retrieve the latest official TWSE MI_INDEX table."""
    today = dt.datetime.now(TW_TZ).date()
    for offset in range(8):
        d_obj = today - dt.timedelta(days=offset)
        if d_obj.weekday() >= 5:
            continue
        dt_str = d_obj.strftime("%Y%m%d")
        d_iso = d_obj.strftime("%Y-%m-%d")
        url = f"https://www.twse.com.tw/rwd/zh/afterTrading/MI_INDEX?date={dt_str}&type=ALLBUT0999&response=json"
        try:
            r = session.get(url, headers=YAHOO_HEADERS, timeout=20)
            r.raise_for_status()
            payload = r.json()
            if payload.get("stat") != "OK":
                continue
            tables = payload.get("tables") or []
            target_tbl = None
            for t in tables:
                flds = [str(x).strip() for x in (t.get("fields") or [])]
                if "證券代號" in flds and "成交金額" in flds and "收盤價" in flds:
                    target_tbl = t
                    break
            if not target_tbl:
                continue
            flds = [str(x).strip() for x in target_tbl["fields"]]
            idx_code = flds.index("證券代號")
            idx_name = flds.index("證券名稱") if "證券名稱" in flds else -1
            idx_vol = flds.index("成交股數") if "成交股數" in flds else -1
            idx_val = flds.index("成交金額")
            idx_close = flds.index("收盤價")
            idx_bid = flds.index("最後揭示買價") if "最後揭示買價" in flds else -1
            idx_ask = flds.index("最後揭示賣價") if "最後揭示賣價" in flds else -1

            out: Dict[str, dict] = {}
            for row in target_tbl.get("data") or []:
                if len(row) <= max(idx_code, idx_val, idx_close):
                    continue
                sid = str(row[idx_code]).strip()
                if not re.fullmatch(r"[1-9]\d{3}", sid):
                    continue
                cp = _parse_num(row[idx_close])
                if cp is None or cp <= 0:
                    b = _parse_num(row[idx_bid]) if idx_bid >= 0 and len(row) > idx_bid else None
                    a = _parse_num(row[idx_ask]) if idx_ask >= 0 and len(row) > idx_ask else None
                    cp = (b + a) / 2.0 if (b and a) else (b or a)
                tval = _parse_num(row[idx_val]) or 0.0
                tvol = _parse_num(row[idx_vol]) if idx_vol >= 0 and len(row) > idx_vol else 0.0
                tvol = tvol if tvol is not None else 0.0
                if cp is not None and cp > 0:
                    out[sid] = {
                        "name": str(row[idx_name]).strip() if idx_name >= 0 else sid,
                        "date": d_iso,
                        "close": round(cp, 2),
                        "volume": tvol,
                        "turn_m": round(tval / 1e6, 2),
                    }
            if len(out) >= 800:
                print(f"[fetcher] TWSE MI_INDEX: {len(out)} common stocks (date={d_iso})", flush=True)
                return d_iso, out
        except Exception as exc:
            print(f"[warn] TWSE MI_INDEX {dt_str} failed: {exc}", flush=True)
    return None, {}


def build_universe(geju: dict, twse_day: Dict[str, dict]) -> Dict[str, dict]:
    universe: Dict[str, dict] = {}
    for st in geju.get("stocks", []):
        sid = str(st.get("stock_id", "")).strip()
        if not re.fullmatch(r"[1-9]\d{3}", sid):
            continue
        mkt = str(st.get("market", "")).strip().lower()
        if mkt not in ("twse", "tpex"):
            mkt = "twse" if sid in twse_day else "tpex"
        ind = str(st.get("industry", "")).strip() or "其他業"
        is_fin = 1 if (st.get("is_financial") or ind in FINANCIAL_CODES_FALLBACK) else 0
        universe[sid] = {
            "stock_id": sid,
            "name": str(st.get("name", "")).strip() or sid,
            "market": mkt,
            "industry": ind,
            "is_financial": is_fin,
            "geju_json": json.dumps(_compact_geju(st), ensure_ascii=False, separators=(",", ":")),
        }

    added = 0
    for sid, row in twse_day.items():
        if sid in universe:
            continue
        universe[sid] = {
            "stock_id": sid,
            "name": row["name"] or sid,
            "market": "twse",
            "industry": "其他業",
            "is_financial": 0,
            "geju_json": None,
        }
        added += 1

    print(
        f"[fetcher] Universe ready: {len(universe)} stocks "
        f"(twse={sum(1 for x in universe.values() if x['market']=='twse')}, "
        f"tpex={sum(1 for x in universe.values() if x['market']=='tpex')}, "
        f"added_beyond_geju={added})",
        flush=True,
    )
    return universe


def _fetch_yahoo_one(args: Tuple[int, str, str]) -> Tuple[str, List[Tuple[str, float, float, float]], Optional[str]]:
    idx, sid, market = args
    sfx = ".TW" if market == "twse" else ".TWO"
    hosts = ("query1.finance.yahoo.com", "query2.finance.yahoo.com")
    last_err = None
    for attempt in range(3):
        host = hosts[(idx + attempt) % 2]
        url = f"https://{host}/v8/finance/chart/{sid}{sfx}?range=3mo&interval=1d"
        try:
            r = requests.get(url, headers=YAHOO_HEADERS, timeout=10)
            if r.status_code == 404:
                return sid, [], "404"
            if r.status_code in (429, 500, 502, 503, 504):
                last_err = f"HTTP {r.status_code}"
                time.sleep(0.45 * (attempt + 1))
                continue
            r.raise_for_status()
            payload = r.json()
            res_list = (payload.get("chart") or {}).get("result") or []
            if not res_list:
                return sid, [], "empty_result"
            res = res_list[0]
            ts_list = res.get("timestamp") or []
            quotes = ((res.get("indicators") or {}).get("quote") or [{}])[0]
            closes = quotes.get("close") or []
            vols = quotes.get("volume") or []
            by_date: Dict[str, Tuple[float, float, float]] = {}
            for ts, c, v in zip(ts_list, closes, vols):
                if c is None or c <= 0:
                    continue
                d_iso = dt.datetime.fromtimestamp(int(ts), tz=TW_TZ).strftime("%Y-%m-%d")
                vol = float(v) if v is not None and v >= 0 else 0.0
                turn_m = round(float(c) * vol / 1e6, 2)
                by_date[d_iso] = (round(float(c), 2), vol, turn_m)
            bars = [(d, vals[0], vals[1], vals[2]) for d, vals in sorted(by_date.items())]
            return sid, bars, None
        except Exception as exc:
            last_err = str(exc)
            time.sleep(0.35 * (attempt + 1))
    return sid, [], last_err


def fetch_yahoo_history(
    universe: Dict[str, dict], max_workers: int = 16
) -> Tuple[Dict[str, List[Tuple[str, float, float, float]]], int]:
    items = [(i, sid, meta["market"]) for i, (sid, meta) in enumerate(sorted(universe.items()))]
    results: Dict[str, List[Tuple[str, float, float, float]]] = {}
    err_counter: Counter = Counter()
    failed = 0
    t0 = time.time()
    print(f"[fetcher] Fetching 3mo daily OHLCV for {len(items)} stocks (workers={max_workers}, UA=Mozilla/5.0)...", flush=True)

    with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as ex:
        for sid, bars, err in ex.map(_fetch_yahoo_one, items):
            if bars:
                results[sid] = bars
            else:
                failed += 1
                err_counter[str(err)[:40]] += 1

    fail_rate = failed / max(1, len(items))
    print(
        f"[fetcher] Yahoo 3mo finished in {time.time() - t0:.1f}s | "
        f"ok={len(results)}/{len(items)} ({(1 - fail_rate)*100:.1f}%) | "
        f"errs={dict(err_counter.most_common(5))}",
        flush=True,
    )
    if fail_rate > 0.15:
        print(f"[ALERT] Yahoo Finance failure rate {fail_rate*100:.1f}% exceeds 15% threshold!", flush=True)
    return results, failed


def fetch_tpex_latest_via_mis(
    session: requests.Session, otc_codes: List[str]
) -> Tuple[Optional[str], Dict[str, Tuple[float, float, float]], Dict[str, str]]:
    out: Dict[str, Tuple[float, float, float]] = {}
    names: Dict[str, str] = {}
    dates: List[str] = []
    batch_size = 70
    for i in range(0, len(otc_codes), batch_size):
        chunk = otc_codes[i : i + batch_size]
        ex_ch = "|".join(f"otc_{c}.tw" for c in chunk)
        url = f"https://mis.twse.com.tw/stock/api/getStockInfo.jsp?ex_ch={ex_ch}&json=1&delay=0"
        try:
            r = session.get(url, headers=YAHOO_HEADERS, timeout=12)
            r.raise_for_status()
            for item in r.json().get("msgArray", []):
                cid = str(item.get("c", "")).strip()
                if not cid:
                    continue
                nm = str(item.get("n", "")).strip()
                if nm:
                    names[cid] = nm
                d_iso = _parse_roc_date(item.get("d"))
                if d_iso:
                    dates.append(d_iso)
                px = _parse_num(item.get("z"))
                if px is None or px <= 0:
                    b = _parse_num(str(item.get("b", "")).split("_")[0])
                    a = _parse_num(str(item.get("a", "")).split("_")[0])
                    if b and a:
                        px = (b + a) / 2.0
                    else:
                        px = b or a or _parse_num(item.get("y"))
                v_lots = _parse_num(item.get("v")) or 0.0
                if px is not None and px > 0:
                    vol_shares = v_lots * 1000.0
                    turn_m = round(px * vol_shares / 1e6, 2)
                    out[cid] = (round(px, 2), vol_shares, turn_m)
        except Exception as exc:
            print(f"[warn] MIS otc chunk {i} error: {exc}", flush=True)
        time.sleep(0.12)
    latest_date = Counter(dates).most_common(1)[0][0] if dates else None
    print(f"[fetcher] TPEx MIS latest overlay: {len(out)} stocks (date={latest_date})", flush=True)
    return latest_date, out, names


def _try_load_incremental_seed(mi_latest_date: Optional[str]) -> Optional[Tuple[List[str], Dict[str, Dict[str, Tuple[float, float, float, str]]]]]:
    """Load prior bars from data/sector_flow.json if gap to mi_latest_date is <= 4 calendar days."""
    if not mi_latest_date or not os.path.exists(SECTOR_JSON_PATH):
        return None
    try:
        with open(SECTOR_JSON_PATH, encoding="utf-8") as f:
            prev = json.load(f)
        dates = (prev.get("meta") or {}).get("dates") or []
        stocks = prev.get("stocks") or {}
        if len(dates) < 50 or len(stocks) < 1200:
            return None
        prev_last = dt.date.fromisoformat(dates[-1])
        curr_last = dt.date.fromisoformat(mi_latest_date)
        gap_days = (curr_last - prev_last).days
        if gap_days < 0 or gap_days > 4:
            return None
        merged: Dict[str, Dict[str, Tuple[float, float, float, str]]] = {}
        for sid, st in stocks.items():
            cs = st.get("c") or []
            ts = st.get("t") or []
            dmap: Dict[str, Tuple[float, float, float, str]] = {}
            for d, c, tm in zip(dates, cs, ts):
                if c is not None and c > 0:
                    tm_val = float(tm) if tm is not None and tm >= 0 else 0.0
                    dmap[d] = (float(c), 0.0, tm_val, "seed_json")
            if dmap:
                merged[sid] = dmap
        print(
            f"[fetcher] Incremental seed ready from {SECTOR_JSON_PATH}: "
            f"{len(dates)} dates ({dates[0]}..{dates[-1]}), gap={gap_days}d -> target={mi_latest_date}",
            flush=True,
        )
        return dates, merged
    except Exception as exc:
        print(f"[warn] Incremental seed load skipped: {exc}", flush=True)
        return None


def run_fetch(full: bool = False) -> None:
    t0 = time.time()
    os.makedirs(DATA_DIR, exist_ok=True)
    session = requests.Session()
    session.headers.update(OFFICIAL_HEADERS)

    geju = load_geju_snapshot()
    mi_latest_date, mi_day = fetch_twse_mi_index_latest(session)
    universe = build_universe(geju, mi_day)

    merged: Dict[str, Dict[str, Tuple[float, float, float, str]]] = {}
    yahoo_ok = 0
    yahoo_failed = 0
    mode = "full"
    latest_hist_date = None

    inc = None if full else _try_load_incremental_seed(mi_latest_date)
    if inc is not None:
        mode = "incremental"
        inc_dates, merged = inc
        latest_hist_date = inc_dates[-1]
        yahoo_ok = len(merged)
    else:
        yahoo_bars, yahoo_failed = fetch_yahoo_history(universe, max_workers=16)
        yahoo_ok = len(yahoo_bars)
        if yahoo_ok < 1000:
            raise RuntimeError(f"Too few Yahoo Finance bars retrieved ({yahoo_ok}). Aborting DB overwrite.")
        date_counts: Counter = Counter()
        for bars in yahoo_bars.values():
            for d, _, _, _ in bars:
                date_counts[d] += 1
        threshold = max(100, int(yahoo_ok * 0.50))
        canonical_dates = sorted(d for d, cnt in date_counts.items() if cnt >= threshold)
        latest_hist_date = canonical_dates[-1] if canonical_dates else None
        print(
            f"[fetcher] Yahoo canonical dates: {len(canonical_dates)} "
            f"({canonical_dates[0] if canonical_dates else 'NA'} .. {latest_hist_date})",
            flush=True,
        )
        for sid, bars in yahoo_bars.items():
            merged[sid] = {d: (c, v, tm, "yahoo") for d, c, v, tm in bars}

    # Overlay official latest day for BOTH TWSE (MI_INDEX) and TPEx (MIS) so markets stay aligned
    twse_overlaid = 0
    tpex_overlaid = 0
    if mi_latest_date and (not latest_hist_date or mi_latest_date >= latest_hist_date):
        otc_codes = [sid for sid, m in universe.items() if m["market"] == "tpex"]
        mis_date, mis_rows, mis_names = fetch_tpex_latest_via_mis(session, otc_codes)
        for sid, nm in mis_names.items():
            if sid in universe and nm:
                universe[sid]["name"] = nm

        # Overlay TWSE rows from MI_INDEX (always exact TradeValue & clean UTF-8 name)
        for sid, row in mi_day.items():
            if row["date"] == mi_latest_date and sid in universe:
                if row.get("name"):
                    universe[sid]["name"] = row["name"]
                merged.setdefault(sid, {})[mi_latest_date] = (
                    row["close"],
                    row["volume"],
                    row["turn_m"],
                    "twse_mi_index",
                )
                twse_overlaid += 1

        # Overlay TPEx rows if MIS date matches MI_INDEX date
        if mis_date == mi_latest_date:
            for sid, (px, vol, tm) in mis_rows.items():
                if sid in universe:
                    merged.setdefault(sid, {})[mis_date] = (px, vol, tm, "tpex_mis")
                    tpex_overlaid += 1
        else:
            print(
                f"[warn] TPEx MIS date ({mis_date}) != TWSE MI_INDEX date ({mi_latest_date}); "
                f"TPEx rows not overlaid on {mi_latest_date}.",
                flush=True,
            )
        print(
            f"[fetcher] Official overlay ({mi_latest_date}): TWSE={twse_overlaid}, TPEx={tpex_overlaid}",
            flush=True,
        )

    # Persist to SQLite cleanly
    if os.path.exists(DB_PATH):
        os.remove(DB_PATH)
    conn = sqlite3.connect(DB_PATH)
    init_db(conn)

    stock_rows = [
        (m["stock_id"], m["name"], m["market"], m["industry"], m["is_financial"], m["geju_json"])
        for m in universe.values()
    ]
    conn.executemany(
        "INSERT OR REPLACE INTO stocks(stock_id, name, market, industry, is_financial, geju_json) VALUES (?, ?, ?, ?, ?, ?)",
        stock_rows,
    )

    bar_rows = []
    for sid, dmap in merged.items():
        for d, (c, v, tm, src) in dmap.items():
            bar_rows.append((sid, d, c, v, tm, src))
    conn.executemany(
        "INSERT OR REPLACE INTO daily_bars(stock_id, date, close, volume, turn_m, source) VALUES (?, ?, ?, ?, ?, ?)",
        bar_rows,
    )

    summary = geju.get("summary") or {}
    meta_items = {
        "fetched_at": dt.datetime.now(TW_TZ).isoformat(timespec="seconds"),
        "fetch_mode": mode,
        "geju_ym": str(geju.get("latest_ym") or ""),
        "geju_yq": str(geju.get("latest_yq") or ""),
        "geju_generated_at": str(geju.get("generated_at") or ""),
        "curr_est_year": str(summary.get("curr_est_year") or ""),
        "next_est_year": str(summary.get("next_est_year") or ""),
        "yahoo_ok": str(yahoo_ok),
        "yahoo_failed": str(yahoo_failed),
        "twse_latest_date": str(mi_latest_date or ""),
        "twse_overlaid": str(twse_overlaid),
        "tpex_overlaid": str(tpex_overlaid),
    }
    conn.executemany("INSERT OR REPLACE INTO meta(key, value) VALUES (?, ?)", list(meta_items.items()))
    conn.commit()
    conn.close()

    print(
        f"[fetcher] Done ({mode}) in {time.time() - t0:.1f}s -> {DB_PATH} "
        f"({len(stock_rows)} stocks, {len(bar_rows):,} daily bars)",
        flush=True,
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Fetch TWSE/TPEx daily OHLCV and 《格局》 snapshot.")
    parser.add_argument("--full", action="store_true", help="Force full 3-month Yahoo Finance fetch.")
    args = parser.parse_args()
    run_fetch(full=args.full)
