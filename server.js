import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { mkdir, readFile, readdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, "public");
const dataDir = path.join(__dirname, "data");
const dataFile = path.join(dataDir, "usage.json");
const pidFile = path.join(__dirname, ".server.pid");
const codexHome = process.env.CODEX_HOME || path.join(process.env.USERPROFILE || "", ".codex");
const sessionsDir = path.join(codexHome, "sessions");
const sessionStatsCacheMs = 60_000;
const rateLimitCacheMs = 5_000;
let cachedSessionStats = null;
let cachedSessionStatsAt = 0;
let cachedRateLimit = null;
let cachedRateLimitAt = 0;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

function json(res, status, payload) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store"
  });
  res.end(JSON.stringify(payload));
}

async function readRequestBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1024 * 1024) {
      throw new Error("Request body is too large");
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function readUsageFile() {
  try {
    const raw = await readFile(dataFile, "utf8");
    return { ok: true, value: JSON.parse(raw) };
  } catch (error) {
    return { ok: false, error: error.code === "ENOENT" ? "usage.json not found" : error.message };
  }
}

async function writeUsageFile(value) {
  const payload = {
    remaining: value.remaining === "" || value.remaining == null ? null : Number(value.remaining),
    total: value.total === "" || value.total == null ? null : Number(value.total),
    unit: value.unit || "messages",
    resetAt: value.resetAt || null,
    resetHourLocal: value.resetHourLocal === "" || value.resetHourLocal == null ? 8 : Number(value.resetHourLocal),
    note: value.note || ""
  };

  if (payload.remaining != null && !Number.isFinite(payload.remaining)) {
    throw new Error("remaining must be a number");
  }
  if (payload.total != null && !Number.isFinite(payload.total)) {
    throw new Error("total must be a number");
  }
  if (!Number.isFinite(payload.resetHourLocal)) {
    throw new Error("resetHourLocal must be a number");
  }

  await mkdir(dataDir, { recursive: true });
  await writeFile(dataFile, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return payload;
}

async function walkJsonlFiles(dir) {
  const found = [];
  async function walk(current) {
    let entries = [];
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch {
      return;
    }
    await Promise.all(entries.map(async (entry) => {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
      } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
        found.push(full);
      }
    }));
  }
  await walk(dir);
  return found;
}

async function sessionStats() {
  const now = Date.now();
  if (cachedSessionStats && now - cachedSessionStatsAt < sessionStatsCacheMs) {
    return cachedSessionStats;
  }

  const files = await walkJsonlFiles(sessionsDir);
  let latest = 0;
  for (const file of files) {
    try {
      const info = await stat(file);
      latest = Math.max(latest, info.mtimeMs);
    } catch {
      // File may be rotating while Codex is running.
    }
  }

  cachedSessionStats = {
    count: files.length,
    latestActivityAt: latest ? new Date(latest).toISOString() : null,
    codexHome
  };
  cachedSessionStatsAt = now;
  return cachedSessionStats;
}

async function readRecentTail(file, maxBytes = 1024 * 1024) {
  const info = await stat(file);
  const offset = Math.max(0, info.size - maxBytes);
  const handle = await import("node:fs/promises").then((fs) => fs.open(file, "r"));
  try {
    const buffer = Buffer.alloc(info.size - offset);
    await handle.read(buffer, 0, buffer.length, offset);
    return buffer.toString("utf8");
  } finally {
    await handle.close();
  }
}

async function codexRateLimit() {
  const now = Date.now();
  if (cachedRateLimit && now - cachedRateLimitAt < rateLimitCacheMs) {
    return cachedRateLimit;
  }

  const files = await walkJsonlFiles(sessionsDir);
  const newest = [];
  for (const file of files) {
    try {
      const info = await stat(file);
      newest.push({ file, mtimeMs: info.mtimeMs });
    } catch {
      // Ignore files rotating while Codex is active.
    }
  }
  newest.sort((a, b) => b.mtimeMs - a.mtimeMs);

  for (const item of newest.slice(0, 20)) {
    let text = "";
    try {
      text = await readRecentTail(item.file);
    } catch {
      continue;
    }

    const lines = text.trim().split(/\r?\n/).reverse();
    for (const line of lines) {
      try {
        const event = JSON.parse(line);
        const payload = event.payload;
        if (event.type !== "event_msg" || payload?.type !== "token_count") {
          continue;
        }
        const limits = payload.rate_limits;
        const primary = limits?.primary;
        if (!primary || !Number.isFinite(primary.used_percent)) {
          continue;
        }
        cachedRateLimit = {
          usedPercent: primary.used_percent,
          remainingPercent: Math.max(0, 100 - primary.used_percent),
          resetAt: Number.isFinite(primary.resets_at) ? new Date(primary.resets_at * 1000).toISOString() : null,
          windowMinutes: primary.window_minutes ?? null,
          secondaryUsedPercent: limits?.secondary?.used_percent ?? null,
          secondaryResetAt: Number.isFinite(limits?.secondary?.resets_at) ? new Date(limits.secondary.resets_at * 1000).toISOString() : null,
          planType: limits?.plan_type ?? null,
          reachedType: limits?.rate_limit_reached_type ?? null,
          observedAt: event.timestamp ?? new Date(item.mtimeMs).toISOString(),
          sourceFile: item.file
        };
        cachedRateLimitAt = now;
        return cachedRateLimit;
      } catch {
        // Skip partial or unrelated lines.
      }
    }
  }

  cachedRateLimit = null;
  cachedRateLimitAt = now;
  return null;
}

function nextDailyReset(resetHourLocal) {
  const now = new Date();
  const next = new Date(now);
  next.setHours(resetHourLocal, 0, 0, 0);
  if (next <= now) {
    next.setDate(next.getDate() + 1);
  }
  return next.toISOString();
}

async function statusPayload() {
  const usage = await readUsageFile();
  const stats = await sessionStats();
  const rateLimit = await codexRateLimit();
  const now = new Date().toISOString();
  const source = usage.ok ? usage.value : {};
  const resetHourLocal = Number.isFinite(source.resetHourLocal) ? source.resetHourLocal : 8;
  const autoQuotaAvailable = !!rateLimit;
  const resetAt = rateLimit?.resetAt || source.resetAt || nextDailyReset(resetHourLocal);
  const remaining = autoQuotaAvailable ? Number(rateLimit.remainingPercent.toFixed(1)) : (source.remaining ?? null);
  const total = autoQuotaAvailable ? 100 : (source.total ?? null);
  const unit = autoQuotaAvailable ? "%" : (source.unit || "messages");

  return {
    now,
    source: autoQuotaAvailable ? "codex-rate-limit" : (usage.ok ? "usage.json" : "fallback"),
    quota: {
      remaining,
      total,
      unit,
      resetAt,
      resetHourLocal,
      usedPercent: rateLimit?.usedPercent ?? null,
      windowMinutes: rateLimit?.windowMinutes ?? null,
      note: autoQuotaAvailable
        ? "Auto mode: reading Codex local token_count rate_limits. Remaining is shown as percentage, not absolute message count."
        : (source.note || (usage.ok ? "" : "Codex Desktop did not expose a recent rate-limit event yet. Use Codex once, then this monitor can read the latest local token_count event."))
    },
    rateLimit,
    localCodex: stats,
    readError: usage.ok ? null : usage.error
  };
}

async function serveStatic(req, res) {
  const url = new URL(req.url, "http://localhost");
  const requested = url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname);
  const file = path.normalize(path.join(publicDir, requested));
  if (!file.startsWith(publicDir)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  try {
    await stat(file);
    const ext = path.extname(file);
    res.writeHead(200, {
      "content-type": mimeTypes[ext] || "application/octet-stream",
      "cache-control": "no-cache"
    });
    const stream = createReadStream(file);
    stream.on("error", () => {
      if (!res.headersSent) {
        res.writeHead(500);
      }
      res.end("Read error");
    });
    stream.pipe(res);
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
}

async function removePidFile() {
  try {
    const pid = (await readFile(pidFile, "utf8")).trim();
    if (pid === String(process.pid)) {
      await unlink(pidFile);
    }
  } catch {
    // The file may already be gone.
  }
}

process.on("SIGINT", async () => {
  await removePidFile();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  await removePidFile();
  process.exit(0);
});

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");

  if (req.method === "GET" && url.pathname === "/api/status") {
    try {
      json(res, 200, await statusPayload());
    } catch (error) {
      json(res, 500, { error: error.message });
    }
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/usage") {
    try {
      const body = await readRequestBody(req);
      const saved = await writeUsageFile(JSON.parse(body));
      json(res, 200, { ok: true, saved });
    } catch (error) {
      json(res, 400, { ok: false, error: error.message });
    }
    return;
  }

  await serveStatic(req, res);
});

const preferredPort = Number(process.env.PORT || 4141);
server.listen(preferredPort, "127.0.0.1", () => {
  const address = server.address();
  writeFile(pidFile, String(process.pid), "utf8").catch(() => {});
  console.log(`Codex quota watch running at http://127.0.0.1:${address.port}`);
});
