// Fulcrum Demo E-Commerce — Checkout & Orders Microservice (Node 20 stdlib only)
const http = require("node:http");
const net = require("node:net");

const PORT = Number(process.env.PORT || 4000);
const REDIS_HOST = process.env.REDIS_HOST || "redis";
const REDIS_PORT = Number(process.env.REDIS_PORT || 6379);
const VERSION = process.env.APP_VERSION || "v2.4.1";

let faultMode = process.env.INITIAL_FAULT || "healthy"; // healthy | http_500 | db_timeout | bad_config
const recentLogs = [];

function logLine(level, msg, extra = "") {
  const line = `${new Date().toISOString()} [${level}] checkout-api(${VERSION}): ${msg}${extra ? " " + extra : ""}`;
  recentLogs.push(line);
  if (recentLogs.length > 50) recentLogs.shift();
  if (level === "ERROR" || level === "FATAL") {
    console.error(line);
  } else {
    console.log(line);
  }
}

function redisCommand(cmdParts, timeoutMs = 1200) {
  return new Promise((resolve, reject) => {
    const sock = net.createConnection({ host: REDIS_HOST, port: REDIS_PORT });
    sock.setTimeout(timeoutMs);
    let data = "";
    const encoded =
      `*${cmdParts.length}\r\n` +
      cmdParts.map((p) => `$${Buffer.byteLength(p)}\r\n${p}\r\n`).join("");
    sock.on("connect", () => sock.write(encoded));
    sock.on("data", (chunk) => {
      data += chunk.toString("utf8");
      if (data.includes("\r\n")) {
        sock.end();
        resolve(data.trim());
      }
    });
    sock.on("timeout", () => {
      sock.destroy();
      reject(new Error(`ETIMEDOUT connecting to redis://${REDIS_HOST}:${REDIS_PORT}`));
    });
    sock.on("error", (err) => {
      sock.destroy();
      reject(err);
    });
  });
}

const PRODUCTS = [
  { id: "sku-node-pro", name: "Edge Compute Mesh Node", price: 149, stock: 18, category: "Infrastructure" },
  { id: "sku-telemetry-kit", name: "OpenTelemetry Collector Appliance", price: 89, stock: 34, category: "Observability" },
  { id: "sku-gitops-runner", name: "Canary Rollback Controller", price: 199, stock: 9, category: "Delivery" },
  { id: "sku-sentinel-key", name: "Hardware Approval Yubi-Gate", price: 65, stock: 42, category: "Security" }
];

function sendJSON(res, code, body) {
  res.writeHead(code, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  res.end(JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        resolve({});
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === "OPTIONS") {
    res.writeHead(204, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" });
    return res.end();
  }

  const url = (req.url || "/").split("?")[0];

  if (url === "/health" && req.method === "GET") {
    let redisOk = false;
    let redisErr = "";
    try {
      const pong = await redisCommand(["PING"]);
      redisOk = pong.includes("PONG");
    } catch (e) {
      redisErr = e.message;
    }

    if (faultMode !== "healthy") {
      logLine("ERROR", `Healthcheck failing under injected fault=${faultMode}`, redisErr);
      return sendJSON(res, 503, {
        status: "degraded",
        service: "checkout-api",
        version: VERSION,
        fault_mode: faultMode,
        redis_ok: redisOk,
        error: `Injected fault active (${faultMode}): checkout pipeline returning HTTP 500/503`
      });
    }
    if (!redisOk) {
      logLine("ERROR", `Redis dependency unreachable at ${REDIS_HOST}:${REDIS_PORT}`, redisErr);
      return sendJSON(res, 503, {
        status: "degraded",
        service: "checkout-api",
        version: VERSION,
        fault_mode: "redis_unreachable",
        redis_ok: false,
        error: redisErr || "Redis connection refused"
      });
    }

    return sendJSON(res, 200, {
      status: "ok",
      service: "checkout-api",
      version: VERSION,
      fault_mode: faultMode,
      redis_ok: true
    });
  }

  if (url === "/products" && req.method === "GET") {
    return sendJSON(res, 200, { products: PRODUCTS, fault_mode: faultMode });
  }

  if (url === "/checkout" && req.method === "POST") {
    const body = await readBody(req);
    if (faultMode === "http_500") {
      logLine("ERROR", "POST /checkout 500 Internal Server Error: NullPointerException in PaymentGatewayClient.authorize()");
      return sendJSON(res, 500, { ok: false, error: "PaymentGatewayClient.authorize() failed (fault=http_500)" });
    }
    if (faultMode === "db_timeout") {
      logLine("ERROR", "POST /checkout 504 Gateway Timeout: ledger lock wait timeout exceeded (5000ms)");
      return sendJSON(res, 504, { ok: false, error: "Ledger lock wait timeout exceeded (fault=db_timeout)" });
    }
    if (faultMode === "bad_config") {
      logLine("ERROR", "POST /checkout 502 Bad Gateway: invalid CHECKOUT_SIGNING_PROFILE='v9-missing'");
      return sendJSON(res, 502, { ok: false, error: "Invalid CHECKOUT_SIGNING_PROFILE='v9-missing' in deployment config" });
    }

    let orderSeq = Date.now() % 100000;
    try {
      const incrResp = await redisCommand(["INCR", "fulcrum:orders"]);
      const parsed = Number(incrResp.replace(/^:/, ""));
      if (!Number.isNaN(parsed) && parsed > 0) orderSeq = parsed;
    } catch (e) {
      logLine("ERROR", `Order persist failed: Redis unavailable (${e.message})`);
      return sendJSON(res, 503, { ok: false, error: `Cart session store unreachable: ${e.message}` });
    }

    const orderId = `ORD-${String(orderSeq).padStart(4, "0")}`;
    logLine("INFO", `Order ${orderId} processed`, `items=${(body.items || []).length}`);
    return sendJSON(res, 200, { ok: true, order_id: orderId, status: "confirmed", version: VERSION });
  }

  if (url === "/admin/fault" && req.method === "POST") {
    const body = await readBody(req);
    const next = String(body.mode || "healthy");
    if (next === "crash") {
      logLine("FATAL", "Simulated unhandled exception SIGKILL/crash in checkout-api worker! Exiting with code 137.");
      sendJSON(res, 200, { ok: true, mode: "crashing" });
      setTimeout(() => process.exit(137), 120);
      return;
    }
    faultMode = next;
    logLine(next === "healthy" ? "INFO" : "ERROR", `Fault mode switched to '${faultMode}'`);
    return sendJSON(res, 200, { ok: true, fault_mode: faultMode });
  }

  if (url === "/admin/logs" && req.method === "GET") {
    return sendJSON(res, 200, { logs: recentLogs });
  }

  sendJSON(res, 404, { error: "not found" });
});

server.listen(PORT, "0.0.0.0", () => {
  logLine("INFO", `listening on 0.0.0.0:${PORT} (redis=${REDIS_HOST}:${REDIS_PORT}, fault=${faultMode})`);
});
