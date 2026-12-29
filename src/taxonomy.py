"""
Official Taiwan Industry Value Chain (ic.tpex.org.tw) sub-industry taxonomy crawler.

Fetches all 47 industry chains, deduplicates companyList_* DOM blocks (ic.tpex repeats
hidden/dialog blocks with identical IDs), extracts leaf sub-industry nodes and 4-digit
TWSE/TPEx stock codes, disambiguates duplicate names across chains/stages, and persists
the snapshot to config/ic_taxonomy_seed.json.
"""

from __future__ import annotations

import concurrent.futures
import datetime as dt
import json
import os
import re
import time
from collections import Counter
from typing import Dict, List, Optional, Tuple

import requests
import yaml
from bs4 import BeautifulSoup

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG_DIR = os.path.join(BASE_DIR, "config")
SEED_PATH = os.path.join(CONFIG_DIR, "ic_taxonomy_seed.json")
THEMES_PATH = os.path.join(CONFIG_DIR, "themes.yaml")

ALL_IC_CODES: List[str] = [
    "1000", "2000", "3000", "4100",
    "5100", "5200", "5300", "5400", "5500", "5600", "5700", "5800",
    "6000",
    "A100", "A200", "A300", "AB10", "AB20", "AD10",
    "B000",
    "C100", "C200", "C300", "C400",
    "D000", "E000", "F000", "G000", "H000", "I000", "J000", "K000",
    "L000", "M000", "N000", "O000", "P000", "Q000", "R000", "R300",
    "S000", "T000", "U000", "V000", "W000", "X000", "Y000",
]

HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 "
        "(KHTML, like Gecko) Chrome/131.0 Safari/537.36"
    ),
    "Accept-Language": "zh-TW,zh;q=0.9,en;q=0.8",
}

STK_RE = re.compile(r"company_basic\.php\?stk_code=(\d{4})\b")
TITLE_RE = re.compile(r"產業價值鏈資訊平台\s*>\s*(.+?)(?:產業鏈簡介|簡介)?\s*$")
COUNT_SUFFIX_RE = re.compile(r"\s*[\(（]\s*\d+\s*家\s*[\)）]\s*$")


def _clean_text(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").replace("\xa0", " ").replace("&nbsp;", " ")).strip()


def discover_ic_codes(session: requests.Session) -> List[str]:
    codes = set(ALL_IC_CODES)
    try:
        r = session.get("https://ic.tpex.org.tw/index.php", timeout=15)
        r.raise_for_status()
        r.encoding = "utf-8"
        for code in re.findall(r"introduce\.php\?ic=([A-Z0-9]+)", r.text):
            codes.add(code.strip())
    except Exception as exc:
        print(f"[warn] ic.tpex index discovery fallback to static list: {exc}", flush=True)
    return sorted(codes)


def _extract_stocks_from_node(node) -> List[str]:
    stks = set()
    for a in node.find_all("a", href=True):
        m = STK_RE.search(a["href"])
        if m:
            code = m.group(1)
            if re.fullmatch(r"[1-9]\d{3}", code):
                stks.add(code)
    return sorted(stks)


def parse_chain_html(ic_code: str, html: str) -> Tuple[str, List[dict]]:
    soup = BeautifulSoup(html, "lxml")
    chain_name = ic_code
    if soup.title and soup.title.string:
        raw_title = _clean_text(soup.title.string)
        m_title = TITLE_RE.search(raw_title)
        if m_title:
            chain_name = _clean_text(m_title.group(1))
        else:
            chain_name = raw_title.split(">")[-1].replace("產業鏈簡介", "").strip() or ic_code

    # Deduplicate companyList_* blocks (ic.tpex duplicates dialog/hidden containers in HTML)
    seen_box_codes = set()
    merged_by_name: Dict[str, dict] = {}
    ordered_keys: List[str] = []

    for div in soup.find_all("div", id=re.compile(r"^companyList_[A-Z0-9_]+$")):
        div_id = div.get("id", "")
        bcode = div_id.replace("companyList_", "", 1).strip()
        if not bcode or bcode in seen_box_codes:
            continue
        seen_box_codes.add(bcode)
        btitle = _clean_text(div.get("title", "")) or bcode

        sc_links = div.find_all("div", id=re.compile(r"^sc_link_[A-Z0-9_]+$"))
        if sc_links:
            for sc_div in sc_links:
                sc_code = sc_div.get("id", "").replace("sc_link_", "", 1).strip()
                raw_label = _clean_text(sc_div.get_text(" ", strip=True))
                raw_label = raw_label.replace("►", "").replace("▸", "").strip()
                sc_name = _clean_text(COUNT_SUFFIX_RE.sub("", raw_label))
                if not sc_name:
                    sc_name = sc_code
                tbl = div.find("table", id=f"sc_company_{sc_code}")
                stks = _extract_stocks_from_node(tbl) if tbl is not None else []
                if not stks:
                    continue
                if sc_name.startswith(btitle) or btitle in ("其他", ""):
                    disp_name = sc_name
                else:
                    disp_name = f"{btitle}・{sc_name}"
                key = disp_name
                if key in merged_by_name:
                    merged_by_name[key]["stocks"] = sorted(set(merged_by_name[key]["stocks"]) | set(stks))
                else:
                    merged_by_name[key] = {
                        "id": f"ic_{sc_code}",
                        "raw_code": sc_code,
                        "name": disp_name,
                        "parent_code": ic_code,
                        "parent_name": chain_name,
                        "kind": "official",
                        "description": f"官方產業價值鏈（{chain_name}）細分節點：{disp_name}",
                        "stocks": stks,
                    }
                    ordered_keys.append(key)
        else:
            stks = _extract_stocks_from_node(div)
            if not stks:
                continue
            disp_name = btitle
            key = disp_name
            if key in merged_by_name:
                # Merge identical-title sibling boxes inside the same chain (e.g., D400 & D600)
                merged_by_name[key]["stocks"] = sorted(set(merged_by_name[key]["stocks"]) | set(stks))
            else:
                merged_by_name[key] = {
                    "id": f"ic_{bcode}",
                    "raw_code": bcode,
                    "name": disp_name,
                    "parent_code": ic_code,
                    "parent_name": chain_name,
                    "kind": "official",
                    "description": f"官方產業價值鏈（{chain_name}）細分節點：{disp_name}",
                    "stocks": stks,
                }
                ordered_keys.append(key)

    return chain_name, [merged_by_name[k] for k in ordered_keys]


def _fetch_one_chain(ic_code: str) -> Tuple[str, str, List[dict], Optional[str]]:
    url = f"https://ic.tpex.org.tw/introduce.php?ic={ic_code}"
    session = requests.Session()
    session.headers.update(HEADERS)
    last_err = None
    for attempt in range(3):
        try:
            r = session.get(url, timeout=18)
            if r.status_code == 404:
                return ic_code, ic_code, [], "HTTP 404"
            r.raise_for_status()
            r.encoding = "utf-8"
            chain_name, nodes = parse_chain_html(ic_code, r.text)
            return ic_code, chain_name, nodes, None
        except Exception as exc:
            last_err = str(exc)
            time.sleep(0.5 * (attempt + 1))
    return ic_code, ic_code, [], last_err


def disambiguate_names(nodes: List[dict]) -> List[dict]:
    name_counts = Counter(n["name"] for n in nodes)
    for n in nodes:
        if name_counts[n["name"]] > 1:
            p = n["parent_name"]
            if not n["name"].startswith(p):
                n["name"] = f"{p}・{n['name']}"
    # Second safety pass if still colliding (append raw_code)
    name_counts_2 = Counter(n["name"] for n in nodes)
    for n in nodes:
        if name_counts_2[n["name"]] > 1:
            n["name"] = f"{n['name']} ({n['raw_code']})"
    # Guarantee unique IDs
    seen_ids = set()
    out = []
    for n in nodes:
        nid = n["id"]
        if nid in seen_ids:
            continue
        seen_ids.add(nid)
        out.append(n)
    return out


def fetch_official_taxonomy(save_seed: bool = True, max_workers: int = 8) -> dict:
    session = requests.Session()
    session.headers.update(HEADERS)
    ic_codes = discover_ic_codes(session)
    print(f"[taxonomy] Crawling {len(ic_codes)} official ic.tpex.org.tw industry chains...", flush=True)

    all_nodes: List[dict] = []
    chain_meta: List[dict] = []
    failed: List[Tuple[str, str]] = []

    with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as ex:
        for ic_code, chain_name, nodes, err in ex.map(_fetch_one_chain, ic_codes):
            if err:
                failed.append((ic_code, err))
                print(f"  [warn] {ic_code}: {err}", flush=True)
                continue
            chain_meta.append({"code": ic_code, "name": chain_name, "node_count": len(nodes)})
            all_nodes.extend(nodes)

    all_nodes = disambiguate_names(all_nodes)
    # Sort cleanly by parent_code then raw_code
    all_nodes.sort(key=lambda x: (x["parent_code"], x["raw_code"]))
    chain_meta.sort(key=lambda x: x["code"])

    payload = {
        "source": "https://ic.tpex.org.tw",
        "fetched_at": dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec="seconds"),
        "chain_count": len(chain_meta),
        "node_count": len(all_nodes),
        "failed_chains": failed,
        "chains": chain_meta,
        "sectors": all_nodes,
    }

    if len(all_nodes) >= 100 and save_seed:
        os.makedirs(CONFIG_DIR, exist_ok=True)
        with open(SEED_PATH, "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, indent=2)
        print(
            f"[taxonomy] Saved {len(all_nodes)} official sub-industries across {len(chain_meta)} chains -> {SEED_PATH}",
            flush=True,
        )
    else:
        print(
            f"[taxonomy] Crawled {len(all_nodes)} nodes (failed={len(failed)}); seed overwrite skipped if <100.",
            flush=True,
        )
    return payload


def load_official_taxonomy(refresh: bool = False) -> dict:
    if not refresh and os.path.exists(SEED_PATH):
        with open(SEED_PATH, encoding="utf-8") as f:
            data = json.load(f)
        if len(data.get("sectors", [])) >= 100:
            return data
    live = fetch_official_taxonomy(save_seed=True)
    if len(live.get("sectors", [])) >= 100:
        return live
    if os.path.exists(SEED_PATH):
        print("[warn] Falling back to existing ic_taxonomy_seed.json", flush=True)
        with open(SEED_PATH, encoding="utf-8") as f:
            return json.load(f)
    return live


def load_themes() -> List[dict]:
    with open(THEMES_PATH, encoding="utf-8") as f:
        raw = yaml.safe_load(f) or {}
    out: List[dict] = []
    seen_ids = set()
    for t in raw.get("themes", []):
        tid = str(t["id"]).strip()
        if tid in seen_ids:
            continue
        seen_ids.add(tid)
        stks = sorted({str(c).strip() for c in t.get("stocks", []) if re.fullmatch(r"[1-9]\d{3}", str(c).strip())})
        cat = str(t.get("category", "熱門題材")).strip()
        out.append({
            "id": tid,
            "raw_code": tid,
            "name": str(t["name"]).strip(),
            "parent_code": cat,
            "parent_name": cat,
            "kind": "theme",
            "description": str(t.get("description", "")).strip(),
            "stocks": stks,
        })
    return out


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Crawl ic.tpex.org.tw official sub-industries.")
    parser.add_argument("--refresh", action="store_true", help="Force live crawl and overwrite seed.")
    args = parser.parse_args()
    data = fetch_official_taxonomy(save_seed=True)
    print(f"Summary: chains={data['chain_count']}, nodes={data['node_count']}, failed={len(data['failed_chains'])}")
