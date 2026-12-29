/* Client-side API shim for pure-static GitHub Pages hosting.
 * Intercepts /api/data and /api/health and resolves them from relative data/sector_flow.json.
 */
(function () {
  const realFetch = window.fetch.bind(window);
  let dataPromise = null;

  function loadStaticData() {
    if (!dataPromise) {
      dataPromise = realFetch("data/sector_flow.json", { cache: "no-cache" }).then((res) => {
        if (!res.ok) throw new Error(`Failed to load data/sector_flow.json: HTTP ${res.status}`);
        return res.json();
      });
    }
    return dataPromise;
  }

  window.fetch = async function (input, init) {
    const urlStr = typeof input === "string" ? input : (input && input.url ? input.url : "");
    let path = urlStr;
    try {
      const u = new URL(urlStr, window.location.href);
      path = u.pathname;
    } catch (_) {}

    if (path.endsWith("/api/data") || path === "/api/data") {
      const data = await loadStaticData();
      return new Response(JSON.stringify(data), {
        status: 200,
        headers: { "Content-Type": "application/json; charset=utf-8" },
      });
    }

    if (path.endsWith("/api/health") || path === "/api/health") {
      const data = await loadStaticData();
      const m = data.meta || {};
      return new Response(
        JSON.stringify({
          ok: true,
          latest_date: m.latest_date,
          stock_count: m.stock_count,
          sector_count: m.sector_count,
          geju_ym: m.geju_ym,
          geju_yq: m.geju_yq,
          generated_at: m.generated_at,
        }),
        { status: 200, headers: { "Content-Type": "application/json; charset=utf-8" } }
      );
    }

    return realFetch(input, init);
  };
})();
