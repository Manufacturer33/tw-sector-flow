"""Automated validation tests for tw-sector-flow taxonomy, analytics, and static site build."""

from __future__ import annotations

import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "src"))

from analyzer import eval_geju_horizon  # noqa: E402
from taxonomy import load_official_taxonomy, load_themes  # noqa: E402


class TestTaxonomyAndData(unittest.TestCase):
    def test_official_taxonomy_integrity(self):
        tax = load_official_taxonomy(refresh=False)
        secs = tax.get("sectors", [])
        self.assertGreaterEqual(len(secs), 180, "Expected >= 180 official ic.tpex sub-industries")
        ids = [s["id"] for s in secs]
        names = [s["name"] for s in secs]
        self.assertEqual(len(ids), len(set(ids)), "Duplicate official sector IDs found")
        self.assertEqual(len(names), len(set(names)), "Duplicate ambiguous official sector names found")

    def test_themes_integrity(self):
        themes = load_themes()
        self.assertGreaterEqual(len(themes), 25, "Expected >= 25 curated Taiwan themes")
        ids = [t["id"] for t in themes]
        names = [t["name"] for t in themes]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertEqual(len(names), len(set(names)))
        # Ensure clean separation between semiconductor fab engineering and construction
        fab = next(t for t in themes if t["id"] == "theme_semi_fab")
        self.assertIn("2404", fab["stocks"])
        self.assertIn("6139", fab["stocks"])

    def test_geju_five_color_and_sweet_spot_parity(self):
        base_h = {"y": 2027, "eps": 10.0, "l": 100.0, "m": 150.0, "h": 200.0, "cf": "HIGH"}
        self.assertEqual(eval_geju_horizon(75.0, True, "HIGH", base_h)["z"], "EXTREME_LOW")
        self.assertFalse(eval_geju_horizon(75.0, True, "HIGH", base_h)["ss"])
        self.assertEqual(eval_geju_horizon(90.0, True, "HIGH", base_h)["z"], "BELOW_L")
        self.assertTrue(eval_geju_horizon(90.0, True, "HIGH", base_h)["ss"])
        self.assertEqual(eval_geju_horizon(120.0, True, "HIGH", base_h)["z"], "L_TO_MID")
        self.assertTrue(eval_geju_horizon(120.0, True, "HIGH", base_h)["ss"])
        self.assertFalse(eval_geju_horizon(120.0, False, "HIGH", base_h)["ss"])
        self.assertEqual(eval_geju_horizon(170.0, True, "HIGH", base_h)["z"], "MID_TO_H")
        self.assertFalse(eval_geju_horizon(170.0, True, "HIGH", base_h)["ss"])
        self.assertEqual(eval_geju_horizon(220.0, True, "HIGH", base_h)["z"], "RERATING_OR_HOT")

    def test_sector_flow_json_invariants(self):
        path = os.path.join(ROOT, "data", "sector_flow.json")
        self.assertTrue(os.path.exists(path), "data/sector_flow.json must exist")
        with open(path, encoding="utf-8") as f:
            data = json.load(f)

        meta = data["meta"]
        stocks = data["stocks"]
        sectors = data["sectors"]

        self.assertGreaterEqual(meta["stock_count"], 1500)
        self.assertGreaterEqual(meta["official_count"], 180)
        self.assertGreaterEqual(meta["theme_count"], 25)
        self.assertGreaterEqual(len(meta["dates"]), 40)

        # Verify deduplicated market denominator: mkt_turn_m == sum of unique stocks on last day
        sum_all = round(sum(s["t"][-1] for s in stocks.values()), 1)
        self.assertAlmostEqual(meta["mkt_turn_m"][-1], sum_all, delta=5.0)
        self.assertLess(meta["mkt_turn_ex2330_m"][-1], meta["mkt_turn_m"][-1])
        self.assertLess(meta["mkt_turn_exfin_m"][-1], meta["mkt_turn_m"][-1])

        # Verify v2 cross-chain conglomerate count (2308 Delta spans >= 20 official nodes)
        self.assertIn("oc", stocks["2308"])
        self.assertGreaterEqual(stocks["2308"]["oc"], 20)

        # Verify v3 default liquidity threshold metadata
        self.assertIn("default_min_stk_turn_yi", meta)
        self.assertAlmostEqual(meta["default_min_stk_turn_yi"], 0.3, delta=0.01)

        # Verify every sector breadth, quadrant, heat_5d, streaks, purity, and leaders/laggards invariants
        valid_quads = {"SURGE_START", "CROWDED_HOT", "OUTFLOW_FADE", "COLD_BASE"}
        valid_heat = {-2, -1, 0, 1, 2}
        for sec in sectors:
            self.assertIn(sec["quadrant"], valid_quads)
            self.assertEqual(len(sec["share_series"]), len(meta["dates"]))
            self.assertIn("ew_daily_ret_series", sec)
            self.assertEqual(len(sec["ew_daily_ret_series"]), len(meta["dates"]))
            self.assertEqual(len(sec["heat_5d"]), 5)
            self.assertTrue(all(h in valid_heat for h in sec["heat_5d"]))
            if sec["ew_daily_ret_series"][-1] >= 2.0:
                self.assertEqual(
                    sec["heat_5d"][-1],
                    2,
                    f"{sec['id']} ew_daily_ret={sec['ew_daily_ret_series'][-1]} should have heat_5d[-1]==2",
                )
            self.assertGreaterEqual(sec["inflow_streak"], 0)
            self.assertGreaterEqual(sec["outflow_streak"], 0)
            for wk in ("m1", "m3", "m5", "m20"):
                self.assertIn(wk, sec)
                m = sec[wk]
                self.assertIn("active_count", m)
                self.assertEqual(m["up_count"] + m["flat_count"] + m["down_count"], m["active_count"])
                self.assertLessEqual(m["active_count"], sec["count"])
                self.assertIn("surge_score", m)
                self.assertIsInstance(m["surge_score"], (int, float))
                self.assertGreaterEqual(m["share_pct"], 0.0)
                self.assertLessEqual(m["share_pct"], 100.0)
                if m["active_count"] > 0:
                    self.assertGreater(m["median_rvol"], 0.0)
                else:
                    self.assertEqual(m["median_rvol"], 0.0)
                self.assertGreaterEqual(m["top1_share_pct"], 0.0)
                self.assertLessEqual(m["top1_share_pct"], 100.0)
                self.assertLessEqual(len(m["leaders"]), 4)
                self.assertIn("flow_leaders", m)
                self.assertLessEqual(len(m["flow_leaders"]), 4)
                self.assertLessEqual(len(m["laggards"]), 3)
                # Price-first leaders must be sorted descending by return % and carry v3 fields
                for ld in m["leaders"]:
                    for req_k in ("id", "r", "r1", "rv", "t", "lu"):
                        self.assertIn(req_k, ld)
                leader_rets = [ld["r"] for ld in m["leaders"]]
                self.assertEqual(leader_rets, sorted(leader_rets, reverse=True))

    def test_site_bundle_exists(self):
        site_dir = os.path.join(ROOT, "site")
        if os.path.isdir(site_dir):
            self.assertTrue(os.path.exists(os.path.join(site_dir, "index.html")))
            self.assertTrue(os.path.exists(os.path.join(site_dir, "api-shim.js")))
            self.assertTrue(os.path.exists(os.path.join(site_dir, "favicon.svg")))
            self.assertTrue(os.path.exists(os.path.join(site_dir, "favicon.png")))
            self.assertTrue(os.path.exists(os.path.join(site_dir, "apple-touch-icon.png")))
            self.assertTrue(os.path.exists(os.path.join(site_dir, "data", "sector_flow.json")))
            self.assertTrue(os.path.exists(os.path.join(site_dir, ".nojekyll")))

    def test_term_popover_definitions_complete(self):
        import re

        with open(os.path.join(ROOT, "static", "index.html"), encoding="utf-8") as f:
            html_txt = f.read()
        with open(os.path.join(ROOT, "static", "app.js"), encoding="utf-8") as f:
            js_txt = f.read()

        # Parse keys defined at top level inside `const TERM_DEFS = { ... };`
        m = re.search(r"const TERM_DEFS = \{(.*?)\n  \};", js_txt, re.S)
        self.assertIsNotNone(m, "TERM_DEFS dictionary not found in static/app.js")
        defined_keys = set(re.findall(r"^\s{4}([a-zA-Z0-9_]+):\s*\{", m.group(1), re.M))
        self.assertGreaterEqual(len(defined_keys), 40, "Expected rich TERM_DEFS coverage")

        used_keys = set(re.findall(r'data-term="([a-zA-Z0-9_]+)"', html_txt))
        used_keys |= set(re.findall(r'data-term="([a-zA-Z0-9_]+)"', js_txt))
        # Dynamic template keys interpolated at runtime
        dynamic_keys = {
            "quad_SURGE_START",
            "quad_CROWDED_HOT",
            "quad_OUTFLOW_FADE",
            "quad_COLD_BASE",
            "zone_EXTREME_LOW",
            "zone_BELOW_L",
            "zone_L_TO_MID",
            "zone_MID_TO_H",
            "zone_RERATING_OR_HOT",
            "zone_NA",
            "kind_theme",
            "kind_official",
            "kind_custom",
            "stage_weak_fall",
            "stage_flow_fade",
        }
        missing = sorted((used_keys | dynamic_keys) - defined_keys)
        self.assertEqual(missing, [], f"Missing TERM_DEFS entries for data-term keys: {missing}")


if __name__ == "__main__":
    unittest.main()
