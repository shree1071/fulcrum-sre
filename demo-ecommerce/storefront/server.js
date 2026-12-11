// Fulcrum Demo E-Commerce — Storefront Web UI + Proxy (Node 20 stdlib only)
const http = require("node:http");

const PORT = Number(process.env.PORT || 3000);
const CHECKOUT_URL = (process.env.CHECKOUT_URL || "http://checkout-api:4000").replace(/\/+$/, "");

async function proxyJSON(targetUrl, method = "GET", body = null) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3500);
  try {
    const resp = await fetch(targetUrl, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: ctrl.signal
    });
    const text = await resp.text();
    let json = {};
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    return { status: resp.status, body: json };
  } catch (err) {
    console.error(`${new Date().toISOString()} [ERROR] storefront: upstream ${targetUrl} failed: ${err.message}`);
    return {
      status: 502,
      body: {
        status: "down",
        ok: false,
        error: `502 Bad Gateway — upstream checkout-api (${CHECKOUT_URL}) unreachable: ${err.message}`
      }
    };
  } finally {
    clearTimeout(timer);
  }
}

const HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>Fulcrum Commerce — Live Docker Storefront</title>
<style>
  :root { color-scheme: dark; --bg:#08090a; --card:#111216; --border:rgba(255,255,255,0.09); --text:#f4f5f7; --muted:#9aa0a6; --accent:#5e6ad2; --ok:#26b57f; --err:#e5484d; }
  * { box-sizing:border-box; font-family:Inter,system-ui,-apple-system,sans-serif; }
  body { margin:0; background:var(--bg); color:var(--text); }
  header { display:flex; align-items:center; justify-content:space-between; padding:16px 28px; border-bottom:1px solid var(--border); background:#0c0d10; }
  .brand { display:flex; align-items:center; gap:10px; font-weight:600; font-size:15px; }
  .pill { padding:5px 11px; border-radius:999px; font-size:12px; font-weight:600; border:1px solid var(--border); }
  .pill.ok { color:var(--ok); background:rgba(38,181,127,0.12); border-color:rgba(38,181,127,0.35); }
  .pill.err { color:#ff7b7f; background:rgba(229,72,77,0.14); border-color:rgba(229,72,77,0.45); }
  main { max-width:1040px; margin:28px auto; padding:0 20px; display:grid; grid-template-columns:1fr 340px; gap:20px; }
  .banner { grid-column:1 / -1; padding:14px 18px; border-radius:10px; border:1px solid rgba(229,72,77,0.45); background:rgba(229,72,77,0.1); color:#ffd2d4; display:none; }
  .banner.show { display:flex; justify-content:space-between; align-items:center; gap:12px; }
  .grid { display:grid; grid-template-columns:repeat(auto-fill,minmax(240px,1fr)); gap:14px; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:12px; padding:16px; display:flex; flex-direction:column; gap:10px; }
  .cat { font-size:11px; text-transform:uppercase; letter-spacing:0.06em; color:var(--muted); }
  .price { font-size:20px; font-weight:600; }
  button { cursor:pointer; border-radius:8px; border:1px solid var(--border); padding:9px 12px; font-weight:600; font-size:13px; background:#1b1d24; color:var(--text); }
  button.primary { background:var(--accent); border-color:transparent; color:#fff; }
  button.danger { background:rgba(229,72,77,0.16); border-color:rgba(229,72,77,0.45); color:#ff9699; }
  button:hover { opacity:0.92; }
  .sidebar { display:flex; flex-direction:column; gap:14px; }
  .mono { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; font-size:12px; color:var(--muted); }
  .log { background:#0b0c0e; border:1px solid var(--border); border-radius:8px; padding:10px; min-height:76px; font-size:12px; white-space:pre-wrap; }
  @media (max-width:820px){ main{grid-template-columns:1fr;} }
</style>
</head>
<body>
<header>
  <div class="brand">Fulcrum Commerce <span class="mono">docker-compose :3000</span></div>
  <div id="healthPill" class="pill ok">Checking health...</div>
</header>
<main>
  <div id="outageBanner" class="banner">
    <div>
      <strong>Website Checkout Unavailable</strong>
      <div id="outageDetail" class="mono" style="color:#ffb3b6;margin-top:4px;"></div>
    </div>
    <span class="mono">Fulcrum SRE Monitor</span>
  </div>

  <section>
    <h2 style="margin:0 0 12px;font-size:16px;">Catalog</h2>
    <div id="products" class="grid"></div>
  </section>

  <aside class="sidebar">
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;">
        <strong>Cart</strong>
        <span id="cartCount" class="mono">0 items</span>
      </div>
      <div id="cartItems" class="mono">Empty — add a product to test checkout.</div>
      <button class="primary" onclick="doCheckout()">Complete Checkout</button>
      <div id="checkoutLog" class="log mono">Ready.</div>
    </div>

    <div class="card">
      <strong>Docker Fault Injection Controls</strong>
      <div class="mono">Simulate live outages directly on checkout-api:</div>
      <button class="danger" onclick="injectFault('http_500')">Inject HTTP 500 Failure</button>
      <button class="danger" onclick="injectFault('crash')">Crash checkout-api (Exit 137)</button>
      <button onclick="injectFault('healthy')">Restore Healthy State</button>
    </div>
  </aside>
</main>
<script>
const cart = [];
async function refreshHealth() {
  const pill = document.getElementById("healthPill");
  const banner = document.getElementById("outageBanner");
  const detail = document.getElementById("outageDetail");
  try {
    const r = await fetch("/api/health");
    const d = await r.json();
    if (r.ok && d.status === "ok") {
      pill.className = "pill ok";
      pill.textContent = "HTTP 200 · Storefront + Checkout + Redis OK";
      banner.className = "banner";
    } else {
      pill.className = "pill err";
      pill.textContent = "HTTP " + r.status + " · Service Degraded";
      banner.className = "banner show";
      detail.textContent = d.error || JSON.stringify(d);
    }
  } catch (e) {
    pill.className = "pill err";
    pill.textContent = "Storefront Unreachable";
    banner.className = "banner show";
    detail.textContent = e.message;
  }
}

async function loadProducts() {
  const box = document.getElementById("products");
  try {
    const r = await fetch("/api/products");
    const d = await r.json();
    const list = d.products || [];
    if (!list.length) {
      box.innerHTML = "<div class='card mono'>Catalog unavailable (checkout-api down)</div>";
      return;
    }
    box.innerHTML = list.map(p =>
      "<div class='card'>" +
      "<div class='cat'>" + p.category + "</div>" +
      "<div style='font-weight:600'>" + p.name + "</div>" +
      "<div class='price'>$" + p.price + "</div>" +
      "<button onclick='addToCart(" + JSON.stringify(p) + ")'>Add to Cart</button>" +
      "</div>"
    ).join("");
  } catch (e) {
    box.innerHTML = "<div class='card mono'>Error loading catalog: " + e.message + "</div>";
  }
}

function addToCart(p) {
  cart.push(p);
  document.getElementById("cartCount").textContent = cart.length + " items";
  document.getElementById("cartItems").textContent = cart.map(x => x.name + " ($" + x.price + ")").join("\\n");
}

async function doCheckout() {
  const log = document.getElementById("checkoutLog");
  log.textContent = "Submitting order to /api/checkout...";
  try {
    const r = await fetch("/api/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: cart.length ? cart : [{ id: "sku-node-pro", qty: 1 }] })
    });
    const d = await r.json();
    log.textContent = "HTTP " + r.status + "\\n" + JSON.stringify(d, null, 2);
  } catch (e) {
    log.textContent = "Network error: " + e.message;
  }
  refreshHealth();
}

async function injectFault(mode) {
  const log = document.getElementById("checkoutLog");
  try {
    const r = await fetch("/api/fault", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode })
    });
    const d = await r.json();
    log.textContent = "Fault action -> " + JSON.stringify(d);
  } catch (e) {
    log.textContent = "Fault action error: " + e.message;
  }
  setTimeout(refreshHealth, 350);
  setTimeout(loadProducts, 450);
}

loadProducts();
refreshHealth();
setInterval(refreshHealth, 4000);
</script>
</body>
</html>`;

const server = http.createServer(async (req, res) => {
  const url = (req.url || "/").split("?")[0];

  if (url === "/" && req.method === "GET") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    return res.end(HTML);
  }

  if (url === "/api/health" && req.method === "GET") {
    const r = await proxyJSON(`${CHECKOUT_URL}/health`);
    res.writeHead(r.status, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ storefront: "ok", upstream: CHECKOUT_URL, ...r.body }));
  }

  if (url === "/api/products" && req.method === "GET") {
    const r = await proxyJSON(`${CHECKOUT_URL}/products`);
    res.writeHead(r.status, { "Content-Type": "application/json" });
    return res.end(JSON.stringify(r.body));
  }

  if (url === "/api/checkout" && req.method === "POST") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", async () => {
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch {}
      const r = await proxyJSON(`${CHECKOUT_URL}/checkout`, "POST", body);
      res.writeHead(r.status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(r.body));
    });
    return;
  }

  if (url === "/api/fault" && req.method === "POST") {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", async () => {
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch {}
      const r = await proxyJSON(`${CHECKOUT_URL}/admin/fault`, "POST", body);
      res.writeHead(r.status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(r.body));
    });
    return;
  }

  res.writeHead(404, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ error: "not found" }));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`${new Date().toISOString()} [INFO] storefront: listening on 0.0.0.0:${PORT} -> checkout=${CHECKOUT_URL}`);
});
