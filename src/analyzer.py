"""
Capital flow, momentum, breadth, 4-quadrant rotation, and 《格局》 resonance engine.

Reads data/sector_flow.db + config/ic_taxonomy_seed.json + config/themes.yaml,
computes deduplicated market denominators (NEVER summing overlapping sectors),
multi-horizon (1D/5D/20D) flow metrics, clockwise 4-quadrant positions with
10-day trailing trajectories, and live daily-price-adjusted 《格局》 5-color
valuation zones & ★ 雙軸甜蜜點 for both curr (2026E) and next (2027E) horizons.

Outputs compact data/sector_flow.json containing precomputed sectors plus
compact per-stock 60-day arrays so the browser can recompute Ex-2330,
Ex-Financials, valuation horizons, and user custom themes instantaneously.
"""

from __future__ import annotations

import datetime as dt
import json
import math
import os
import sqlite3
import statistics
from collections import Counter
from typing import Dict, List, Optional, Tuple

from taxonomy import load_official_taxonomy, load_themes

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_DIR = os.path.join(BASE_DIR, "data")
DB_PATH = os.path.join(DATA_DIR, "sector_flow.db")
OUT_PATH = os.path.join(DATA_DIR, "sector_flow.json")

TW_TZ = dt.timezone(dt.timedelta(hours=8))
QUAD_MID_X = 55.0
MAX_DATES = 60
DEFAULT_MIN_STK_TURN_YI = 0.30  # NT$3,000 萬 / 日


def _surge_thresholds(w: int) -> Tuple[float, float]:
    """Return (strong_pct, explosive_pct) thresholds scaled by trading-day window w."""
    if w == 1:
        return (5.0, 9.5)
    if w == 3:
        return (8.0, 15.0)
    if w == 5:
        return (10.0, 20.0)
    return (18.0, 35.0)


def eval_geju_horizon(close: Optional[float], investable: bool, base_conf: str, h: Optional[dict]) -> Optional[dict]:
    if not h or close is None or close <= 0:
        return None
    tl = h.get("l")
    tm = h.get("m")
    th = h.get("h")
    eps = h.get("eps")
    conf = h.get("cf") or base_conf or "NA"
    if eps is not None and eps <= 0:
        conf = "NA"
    if tl is None or tm is None or th is None or tl <= 0:
        return {
            "y": h.get("y"),
            "eps": eps,
            "l": tl,
            "m": tm,
            "h": th,
            "cf": conf,
            "dl": None,
            "dm": None,
            "z": "NA",
            "ss": False,
        }
    dist_l = round((close / tl - 1.0) * 100.0, 1)
    dist_m = round((close / tm - 1.0) * 100.0, 1) if tm > 0 else None
    if dist_l < -20.0:
        zone = "EXTREME_LOW"
    elif close < tl:
        zone = "BELOW_L"
    elif close <= tm:
        zone = "L_TO_MID"
    elif close <= th:
        zone = "MID_TO_H"
    else:
        zone = "RERATING_OR_HOT"
    sweet_spot = bool(investable and conf == "HIGH" and dist_l >= -20.0 and close <= tm)
    return {
        "y": h.get("y"),
        "eps": eps,
        "l": tl,
        "m": tm,
        "h": th,
        "cf": conf,
        "dl": dist_l,
        "dm": dist_m,
        "z": zone,
        "ss": sweet_spot,
    }


def _percentile_rank(val: float, arr: List[float]) -> float:
    if not arr:
        return 50.0
    n = len(arr)
    if n == 1:
        return 50.0
    less = sum(1 for x in arr if x < val)
    eq = sum(1 for x in arr if x == val)
    return round(((less + 0.5 * eq) / n) * 100.0, 1)


def _classify_quadrant(x: float, y: float) -> str:
    if x < QUAD_MID_X and y > 0:
        return "SURGE_START"
    if x >= QUAD_MID_X and y > 0:
        return "CROWDED_HOT"
    if x >= QUAD_MID_X and y <= 0:
        return "OUTFLOW_FADE"
    return "COLD_BASE"


def _compute_window_metrics(
    s_ids: List[str],
    closes_map: Dict[str, List[Optional[float]]],
    turns_map: Dict[str, List[float]],
    sector_turn_m: List[float],
    sector_share_pct: List[float],
    mkt_turn_m: List[float],
    w: int,
    t_end: int,
    min_stk_yi: float = DEFAULT_MIN_STK_TURN_YI,
) -> dict:
    """Compute window [t_end - w + 1 .. t_end] metrics ending at index t_end (inclusive)."""
    start_idx = max(0, t_end - w + 1)
    base_idx = max(0, t_end - w)
    days = t_end - start_idx + 1

    sum_turn_m = sum(sector_turn_m[start_idx : t_end + 1])
    sum_mkt_m = sum(mkt_turn_m[start_idx : t_end + 1])
    avg_turn_yi = (sum_turn_m / days) / 100.0 if days > 0 else 0.0
    turn_yi = sum_turn_m / 100.0
    share_pct = (sum_turn_m / sum_mkt_m * 100.0) if sum_mkt_m > 0 else 0.0

    # Prior baseline share & turnover
    if w == 1:
        p_start, p_end = max(0, t_end - 5), t_end
        p_turn = sector_turn_m[p_start:p_end]
        p_mkt = mkt_turn_m[p_start:p_end]
        base_share = (sum(p_turn) / sum(p_mkt) * 100.0) if sum(p_mkt) > 0 else share_pct
    elif w in (3, 5):
        p_start, p_end = max(0, t_end - 19), t_end + 1
        p_turn = sector_turn_m[p_start:p_end]
        p_mkt = mkt_turn_m[p_start:p_end]
        base_share = (sum(p_turn) / sum(p_mkt) * 100.0) if sum(p_mkt) > 0 else share_pct
    else:
        # 20D vs prior 20D (t-40..t-20)
        p_start = max(0, t_end - 39)
        p_end = max(p_start + 1, t_end - 19)
        p_turn = sector_turn_m[p_start:p_end]
        p_mkt = mkt_turn_m[p_start:p_end]
        base_share = (sum(p_turn) / sum(p_mkt) * 100.0) if sum(p_mkt) > 0 else share_pct

    share_delta_pp = share_pct - base_share

    # 20D trailing baselines for ratio metrics
    s20_start = max(0, t_end - 19)
    days_20 = max(1, t_end - s20_start + 1)
    s20_turn = sector_turn_m[s20_start : t_end + 1]
    s20_mkt = mkt_turn_m[s20_start : t_end + 1]
    share_20d = (sum(s20_turn) / sum(s20_mkt) * 100.0) if sum(s20_mkt) > 0 else share_pct
    avg_turn_20d_m = sum(s20_turn) / len(s20_turn) if s20_turn else 0.0
    avg_turn_w_m = sum_turn_m / days if days > 0 else 0.0

    share_ratio_20d = (share_pct / share_20d) if share_20d > 0.0001 else 1.0
    turn_rvol_20d = (avg_turn_w_m / avg_turn_20d_m) if avg_turn_20d_m > 0.01 else 1.0

    # Sector-wide concentration & weighted return (kept across all constituents for flow lens accuracy)
    max_tw = -1.0
    top1_id = ""
    w_num = 0.0
    w_den = 0.0
    strong_th, explosive_th = _surge_thresholds(w)

    # Liquid stock subset for equal-weight price surge lens: max(avg_w_yi, avg_20_yi) >= min_stk_yi
    eval_perf: List[dict] = []
    all_rets: List[float] = []
    st_rvols: List[float] = []
    up_cnt = 0
    flat_cnt = 0
    down_cnt = 0
    strong_up = 0
    explosive_cnt = 0

    for sid in s_ids:
        cs = closes_map[sid]
        ts = turns_map[sid]
        c_end = cs[t_end]
        c_base = cs[base_idx]
        t_w = sum(ts[start_idx : t_end + 1])
        t_20 = sum(ts[s20_start : t_end + 1])
        avg_w_yi = (t_w / max(1, days)) / 100.0
        avg_20_yi = (t_20 / days_20) / 100.0

        if t_w > max_tw:
            max_tw = t_w
            top1_id = sid

        if c_end is not None and c_base is not None and c_base > 0 and t_end > base_idx:
            ret = (c_end / c_base - 1.0) * 100.0
        elif w == 1 and t_end == 0:
            ret = 0.0
        else:
            ret = 0.0
            for k in range(base_idx, t_end + 1):
                if cs[k] is not None and cs[k] > 0 and c_end is not None:
                    ret = (c_end / cs[k] - 1.0) * 100.0
                    break

        w_num += ret * max(t_w, 0.0)
        w_den += max(t_w, 0.0)
        all_rets.append(ret)

        if max(avg_w_yi, avg_20_yi) < min_stk_yi:
            continue

        st_rvol = round(avg_w_yi / avg_20_yi, 2) if avg_20_yi > 0.005 else 1.0
        st_rvols.append(st_rvol)

        # Single-day return at t_end
        r1 = 0.0
        if t_end >= 1 and cs[t_end] is not None and cs[t_end - 1] is not None and cs[t_end - 1] > 0:
            r1 = (cs[t_end] / cs[t_end - 1] - 1.0) * 100.0

        # Limit-up days inside [start_idx .. t_end]
        lu_days = 0
        for k in range(start_idx, t_end + 1):
            if k >= 1 and cs[k] is not None and cs[k - 1] is not None and cs[k - 1] > 0:
                if (cs[k] / cs[k - 1] - 1.0) * 100.0 >= 9.5:
                    lu_days += 1

        if ret > 0.01:
            up_cnt += 1
        elif ret < -0.01:
            down_cnt += 1
        else:
            flat_cnt += 1
        if ret >= strong_th:
            strong_up += 1
        if ret >= explosive_th or (w == 3 and lu_days >= 1 and ret >= 9.5):
            explosive_cnt += 1

        eval_perf.append({
            "id": sid,
            "r": round(ret, 2),
            "r1": round(r1, 2),
            "rv": st_rvol,
            "t": round(avg_w_yi, 2),
            "lu": lu_days,
        })

    n_all = len(s_ids)
    n_act = len(eval_perf)
    w_ret = (w_num / w_den) if w_den > 0 else (sum(all_rets) / n_all if n_all else 0.0)
    top1_share_pct = round((max_tw / sum_turn_m) * 100.0, 1) if (sum_turn_m > 0 and max_tw > 0) else 0.0

    if n_act > 0:
        ew_ret = sum(p["r"] for p in eval_perf) / n_act
        breadth = (up_cnt / n_act) * 100.0
        median_rvol = round(float(statistics.median(st_rvols)), 2) if st_rvols else 1.0
        exp_ratio = explosive_cnt / n_act
        str_ratio = strong_up / n_act
        surge_score = round(ew_ret + 25.0 * exp_ratio + 12.0 * str_ratio, 2)
    else:
        ew_ret = 0.0
        breadth = 0.0
        median_rvol = 0.0
        surge_score = 0.0

    # Price-first leaders (Top 4 by return %, tie-break self-RVOL then avg daily turnover)
    leaders = sorted(eval_perf, key=lambda x: (x["r"], x["rv"], x["t"]), reverse=True)[:4]
    # Turnover-first flow_leaders (Top 4 positive movers by avg daily turnover)
    flow_leaders = sorted(eval_perf, key=lambda x: (1 if x["r"] > 0 else 0, x["t"], x["r"]), reverse=True)[:4]
    # Weakest price laggards (Top 3 lowest return %)
    laggards = sorted(eval_perf, key=lambda x: (x["r"], -x["rv"]))[:3]

    return {
        "active_count": n_act,
        "turn_yi": round(turn_yi, 2),
        "avg_turn_yi": round(avg_turn_yi, 2),
        "share_pct": round(share_pct, 3),
        "share_delta_pp": round(share_delta_pp, 3),
        "share_ratio_20d": round(share_ratio_20d, 3),
        "turn_rvol_20d": round(turn_rvol_20d, 3),
        "median_rvol": median_rvol,
        "top1_id": top1_id,
        "top1_share_pct": top1_share_pct,
        "weighted_ret_pct": round(w_ret, 2),
        "ew_ret_pct": round(ew_ret, 2),
        "surge_score": surge_score,
        "breadth_pct": round(breadth, 1),
        "up_count": up_cnt,
        "flat_count": flat_cnt,
        "down_count": down_cnt,
        "strong_up_count": strong_up,
        "limit_up_count": explosive_cnt,
        "leaders": leaders,
        "flow_leaders": flow_leaders,
        "laggards": laggards,
    }


def _compute_quad_series(
    s_ids: List[str],
    closes_map: Dict[str, List[Optional[float]]],
    turns_map: Dict[str, List[float]],
    sector_turn_m: List[float],
    sector_share_pct: List[float],
    mkt_turn_m: List[float],
    n_days: int,
) -> Tuple[float, float, str, List[List[float]]]:
    # 3-day smoothed share series
    ma3_share: List[float] = []
    for t in range(n_days):
        lo = max(0, t - 2)
        seg = sector_share_pct[lo : t + 1]
        ma3_share.append(sum(seg) / len(seg) if seg else 0.0)

    trail: List[List[float]] = []
    start_trail = max(0, n_days - 10)
    for t in range(start_trail, n_days):
        qx = _percentile_rank(ma3_share[t], ma3_share[: t + 1] if t >= 15 else ma3_share)
        m5 = _compute_window_metrics(s_ids, closes_map, turns_map, sector_turn_m, sector_share_pct, mkt_turn_m, 5, t)
        s_term = (m5["share_ratio_20d"] - 1.0) / 0.45
        p_term = 0.5 * (m5["weighted_ret_pct"] / 6.0) + 0.5 * ((m5["breadth_pct"] - 50.0) / 25.0)
        qy = round(100.0 * math.tanh(0.60 * s_term + 0.40 * p_term), 1)
        trail.append([qx, qy])

    qx_now, qy_now = trail[-1] if trail else (50.0, 0.0)
    return qx_now, qy_now, _classify_quadrant(qx_now, qy_now), trail


def compute_sector_record(
    sec_def: dict,
    active_ids: List[str],
    closes_map: Dict[str, List[Optional[float]]],
    turns_map: Dict[str, List[float]],
    mkt_turn_m: List[float],
    geju_eval_map: Dict[str, dict],
    n_days: int,
) -> dict:
    # Daily sector turnover & share series
    s_turn_m = [round(sum(turns_map[sid][t] for sid in active_ids), 2) for t in range(n_days)]
    s_share = [
        round((s_turn_m[t] / mkt_turn_m[t] * 100.0), 4) if mkt_turn_m[t] > 0 else 0.0
        for t in range(n_days)
    ]

    # Daily turnover-weighted & equal-weight return series (liquid >= DEFAULT_MIN_STK_TURN_YI fallback all)
    t_last = n_days - 1
    s20_start = max(0, t_last - 19)
    days_20 = max(1, t_last - s20_start + 1)
    liquid_ids = [
        sid for sid in active_ids
        if (sum(turns_map[sid][s20_start : t_last + 1]) / days_20) / 100.0 >= DEFAULT_MIN_STK_TURN_YI
    ]
    ew_pool = liquid_ids if liquid_ids else active_ids

    s_wret_daily: List[float] = [0.0]
    s_ewret_daily: List[float] = [0.0]
    for t in range(1, n_days):
        num = 0.0
        den = 0.0
        ew_all_sum = 0.0
        ew_all_cnt = 0
        ew_pool_sum = 0.0
        ew_pool_cnt = 0
        ew_pool_set = set(ew_pool)
        for sid in active_ids:
            c0 = closes_map[sid][t - 1]
            c1 = closes_map[sid][t]
            tw = turns_map[sid][t]
            if c0 is not None and c1 is not None and c0 > 0:
                r = (c1 / c0 - 1.0) * 100.0
                ew_all_sum += r
                ew_all_cnt += 1
                if sid in ew_pool_set:
                    ew_pool_sum += r
                    ew_pool_cnt += 1
                if tw > 0:
                    num += r * tw
                    den += tw
        if den > 0:
            s_wret_daily.append(round(num / den, 3))
        elif ew_all_cnt > 0:
            s_wret_daily.append(round(ew_all_sum / ew_all_cnt, 3))
        else:
            s_wret_daily.append(0.0)
        if ew_pool_cnt > 0:
            s_ewret_daily.append(round(ew_pool_sum / ew_pool_cnt, 3))
        elif ew_all_cnt > 0:
            s_ewret_daily.append(round(ew_all_sum / ew_all_cnt, 3))
        else:
            s_ewret_daily.append(0.0)

    m1 = _compute_window_metrics(active_ids, closes_map, turns_map, s_turn_m, s_share, mkt_turn_m, 1, t_last)
    m3 = _compute_window_metrics(active_ids, closes_map, turns_map, s_turn_m, s_share, mkt_turn_m, 3, t_last)
    m5 = _compute_window_metrics(active_ids, closes_map, turns_map, s_turn_m, s_share, mkt_turn_m, 5, t_last)
    m20 = _compute_window_metrics(active_ids, closes_map, turns_map, s_turn_m, s_share, mkt_turn_m, 20, t_last)

    qx, qy, quad, quad_trail = _compute_quad_series(
        active_ids, closes_map, turns_map, s_turn_m, s_share, mkt_turn_m, n_days
    )

    # 60D share percentile of latest day
    share_pctile_60d = _percentile_rank(s_share[-1], s_share) if s_share else 50.0

    # 5-day equal-weight daily heat strip & consecutive up/down streaks (never marks rising days green!)
    h_state: List[int] = []
    for t in range(n_days):
        lo = max(0, t - 19)
        seg = s_share[lo : t + 1]
        sh_ma20 = sum(seg) / len(seg) if seg else 0.0
        ratio_d = (s_share[t] / sh_ma20) if sh_ma20 > 0.0001 else 1.0
        ew_d = s_ewret_daily[t]
        if ew_d >= 2.0 or (ew_d >= 1.0 and ratio_d >= 1.05):
            h_state.append(2)
        elif ew_d >= 0.3:
            h_state.append(1)
        elif ew_d <= -2.0 or (ew_d <= -1.0 and ratio_d >= 1.10):
            h_state.append(-2)
        elif ew_d <= -0.3:
            h_state.append(-1)
        else:
            h_state.append(0)
    heat_5d = h_state[max(0, n_days - 5) : n_days]
    inflow_streak = 0
    if h_state and h_state[-1] >= 1:
        for val in reversed(h_state):
            if val >= 1:
                inflow_streak += 1
            else:
                break
    outflow_streak = 0
    if h_state and h_state[-1] <= -1:
        for val in reversed(h_state):
            if val <= -1:
                outflow_streak += 1
            else:
                break

    # 《格局》 aggregations
    scores = []
    inv_cnt = 0
    ss_curr_ids = []
    ss_next_ids = []
    for sid in active_ids:
        g = geju_eval_map.get(sid)
        if not g:
            continue
        if g.get("sc") is not None:
            scores.append(g["sc"])
        if g.get("inv"):
            inv_cnt += 1
        if g.get("ch") and g["ch"].get("ss"):
            ss_curr_ids.append(sid)
        if g.get("nh") and g["nh"].get("ss"):
            ss_next_ids.append(sid)

    return {
        "id": sec_def["id"],
        "name": sec_def["name"],
        "kind": sec_def["kind"],
        "parent_code": sec_def.get("parent_code", ""),
        "parent_name": sec_def.get("parent_name", ""),
        "description": sec_def.get("description", ""),
        "stock_ids": active_ids,
        "count": len(active_ids),
        "m1": m1,
        "m3": m3,
        "m5": m5,
        "m20": m20,
        "quad_x": qx,
        "quad_y": qy,
        "quadrant": quad,
        "quad_trail": quad_trail,
        "heat_5d": heat_5d,
        "inflow_streak": inflow_streak,
        "outflow_streak": outflow_streak,
        "share_pctile_60d": share_pctile_60d,
        "share_series": [round(x, 3) for x in s_share],
        "turn_yi_series": [round(x / 100.0, 2) for x in s_turn_m],
        "daily_ret_series": s_wret_daily,
        "ew_daily_ret_series": s_ewret_daily,
        "geju_avg_score": round(sum(scores) / len(scores), 2) if scores else None,
        "geju_scored_count": len(scores),
        "investable_count": inv_cnt,
        "sweet_spot_curr_count": len(ss_curr_ids),
        "sweet_spot_next_count": len(ss_next_ids),
        "sweet_spot_curr_ids": ss_curr_ids,
        "sweet_spot_next_ids": ss_next_ids,
    }


def _round_compact_arr(arr: List[Optional[float]], digits: int) -> List[Optional[float]]:
    out = []
    for x in arr:
        if x is None:
            out.append(None)
        elif digits == 0:
            out.append(round(x))
        else:
            out.append(round(x, digits))
    return out


def run_analyze() -> dict:
    if not os.path.exists(DB_PATH):
        raise FileNotFoundError(f"{DB_PATH} missing. Run src/fetcher.py first.")

    conn = sqlite3.connect(DB_PATH)
    meta_rows = dict(conn.execute("SELECT key, value FROM meta").fetchall())
    stock_rows = conn.execute(
        "SELECT stock_id, name, market, industry, is_financial, geju_json FROM stocks"
    ).fetchall()

    # Determine canonical dates (>= 50% coverage)
    bar_counts = conn.execute(
        "SELECT date, COUNT(*) FROM daily_bars WHERE close > 0 GROUP BY date ORDER BY date ASC"
    ).fetchall()
    total_stks_with_bars = conn.execute("SELECT COUNT(DISTINCT stock_id) FROM daily_bars").fetchone()[0]
    min_cov = max(100, int(total_stks_with_bars * 0.50))
    canonical_dates = [d for d, cnt in bar_counts if cnt >= min_cov][-MAX_DATES:]
    if len(canonical_dates) < 20:
        raise RuntimeError(f"Insufficient canonical trading dates: {len(canonical_dates)}")
    date_idx = {d: i for i, d in enumerate(canonical_dates)}
    n_days = len(canonical_dates)
    min_date = canonical_dates[0]

    # Load bars into aligned dense arrays
    raw_close: Dict[str, List[Optional[float]]] = {}
    raw_turn: Dict[str, List[float]] = {}
    for sid, d, c, tm in conn.execute(
        "SELECT stock_id, date, close, turn_m FROM daily_bars WHERE date >= ? ORDER BY date ASC",
        (min_date,),
    ):
        idx = date_idx.get(d)
        if idx is None:
            continue
        if sid not in raw_close:
            raw_close[sid] = [None] * n_days
            raw_turn[sid] = [0.0] * n_days
        if c is not None and c > 0:
            raw_close[sid][idx] = float(c)
        raw_turn[sid][idx] = float(tm) if tm is not None and tm >= 0 else 0.0
    conn.close()

    # Forward-fill closes for return continuity (halted days keep turn_m = 0.0)
    universe_meta: Dict[str, dict] = {}
    closes_map: Dict[str, List[Optional[float]]] = {}
    turns_map: Dict[str, List[float]] = {}
    geju_eval_map: Dict[str, dict] = {}
    compact_stocks: Dict[str, dict] = {}

    for sid, name, mkt, ind, is_fin, geju_json in stock_rows:
        if sid not in raw_close:
            continue
        cs = raw_close[sid]
        ts = raw_turn[sid]
        # Require at least one valid close in the window
        last_c = None
        for i in range(n_days):
            if cs[i] is not None and cs[i] > 0:
                last_c = cs[i]
            elif last_c is not None:
                cs[i] = last_c
        # Back-fill leading nulls only if needed? No, leave leading nulls so new IPOs don't get fake history
        if last_c is None:
            continue

        universe_meta[sid] = {
            "name": name,
            "market": mkt,
            "industry": ind,
            "is_financial": int(is_fin),
        }
        closes_map[sid] = cs
        turns_map[sid] = ts

        g_eval = None
        if geju_json:
            g_raw = json.loads(geju_json)
            inv = bool(g_raw.get("inv", False))
            base_cf = g_raw.get("cf") or "NA"
            g_eval = {
                "sc": g_raw.get("sc"),
                "inv": inv,
                "strict": bool(g_raw.get("strict", False)),
                "ch": eval_geju_horizon(last_c, inv, base_cf, g_raw.get("ch")),
                "nh": eval_geju_horizon(last_c, inv, base_cf, g_raw.get("nh")),
            }
            geju_eval_map[sid] = g_eval

        compact_stocks[sid] = {
            "n": name,
            "m": mkt,
            "ind": ind,
            "fin": int(is_fin),
            "c": _round_compact_arr(cs, 2),
            "t": [round(x, 1) if x >= 10 else round(x, 2) for x in ts],
            "g": g_eval,
        }

    # Strictly deduplicated market turnover denominators
    all_sids = sorted(closes_map.keys())
    mkt_turn_m = [round(sum(turns_map[sid][t] for sid in all_sids), 2) for t in range(n_days)]
    mkt_turn_ex2330_m = [
        round(sum(turns_map[sid][t] for sid in all_sids if sid != "2330"), 2) for t in range(n_days)
    ]
    mkt_turn_exfin_m = [
        round(sum(turns_map[sid][t] for sid in all_sids if universe_meta[sid]["is_financial"] == 0), 2)
        for t in range(n_days)
    ]
    mkt_turn_exboth_m = [
        round(
            sum(
                turns_map[sid][t]
                for sid in all_sids
                if sid != "2330" and universe_meta[sid]["is_financial"] == 0
            ),
            2,
        )
        for t in range(n_days)
    ]

    # Load dual-track taxonomies
    official_tax = load_official_taxonomy(refresh=False)
    themes = load_themes()

    sectors: List[dict] = []
    seen_sec_ids = set()
    off_counts: Counter = Counter()
    for sec_def in themes + official_tax.get("sectors", []):
        sid_key = sec_def["id"]
        if sid_key in seen_sec_ids:
            continue
        active_ids = sorted({c for c in sec_def.get("stocks", []) if c in closes_map})
        if len(active_ids) < 2:
            continue
        seen_sec_ids.add(sid_key)
        if sec_def["kind"] == "official":
            for c in active_ids:
                off_counts[c] += 1
        sectors.append(
            compute_sector_record(
                sec_def, active_ids, closes_map, turns_map, mkt_turn_m, geju_eval_map, n_days
            )
        )

    for sid, st_obj in compact_stocks.items():
        st_obj["oc"] = off_counts.get(sid, 0)

    latest_date = canonical_dates[-1]
    latest_month = int(latest_date.split("-")[1])
    recommended_horizon = "next" if latest_month in (12, 1, 2, 3) else "curr"

    curr_yr = int(meta_rows.get("curr_est_year") or latest_date[:4])
    next_yr = int(meta_rows.get("next_est_year") or (curr_yr + 1))

    # Count summary stats
    theme_cnt = sum(1 for s in sectors if s["kind"] == "theme")
    official_cnt = sum(1 for s in sectors if s["kind"] == "official")
    ss_curr_total = sum(1 for g in geju_eval_map.values() if g.get("ch") and g["ch"].get("ss"))
    ss_next_total = sum(1 for g in geju_eval_map.values() if g.get("nh") and g["nh"].get("ss"))

    payload = {
        "meta": {
            "generated_at": dt.datetime.now(TW_TZ).isoformat(timespec="seconds"),
            "latest_date": latest_date,
            "dates": canonical_dates,
            "stock_count": len(all_sids),
            "sector_count": len(sectors),
            "theme_count": theme_cnt,
            "official_count": official_cnt,
            "official_source_fetched_at": official_tax.get("fetched_at"),
            "geju_ym": meta_rows.get("geju_ym", ""),
            "geju_yq": meta_rows.get("geju_yq", ""),
            "geju_generated_at": meta_rows.get("geju_generated_at", ""),
            "curr_est_year": curr_yr,
            "next_est_year": next_yr,
            "recommended_horizon": recommended_horizon,
            "default_min_stk_turn_yi": DEFAULT_MIN_STK_TURN_YI,
            "sweet_spot_curr_total": ss_curr_total,
            "sweet_spot_next_total": ss_next_total,
            "quad_mid_x": QUAD_MID_X,
            "mkt_turn_m": mkt_turn_m,
            "mkt_turn_ex2330_m": mkt_turn_ex2330_m,
            "mkt_turn_exfin_m": mkt_turn_exfin_m,
            "mkt_turn_exboth_m": mkt_turn_exboth_m,
            "yahoo_ok": int(meta_rows.get("yahoo_ok") or 0),
            "yahoo_failed": int(meta_rows.get("yahoo_failed") or 0),
        },
        "sectors": sectors,
        "stocks": compact_stocks,
    }

    os.makedirs(DATA_DIR, exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    sz_mb = os.path.getsize(OUT_PATH) / 1e6
    print(
        f"[analyzer] Done -> {OUT_PATH} ({sz_mb:.2f} MB) | "
        f"dates={n_days} ({canonical_dates[0]}..{latest_date}) | "
        f"stocks={len(all_sids)} | sectors={len(sectors)} (theme={theme_cnt}, official={official_cnt}) | "
        f"mkt_turn_latest={mkt_turn_m[-1]/100:.1f}億 | "
        f"★sweet_spot {curr_yr}E={ss_curr_total}, {next_yr}E={ss_next_total}",
        flush=True,
    )
    return payload


if __name__ == "__main__":
    run_analyze()
