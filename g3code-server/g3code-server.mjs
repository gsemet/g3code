#!/usr/bin/env node
// G3code data server: keeps what the G3code interface stores (realms, folders, colors, icons,
// links, instructions) in one file, ~/.g3code/data.json, so it survives a browser profile reset
// and can be copied to another machine. No dependency: plain Node, or T3 Code itself run with
// ELECTRON_RUN_AS_NODE=1. It listens on 127.0.0.1 only and answers only the G3code interface.
import * as NodeFS from "node:fs";
import * as NodeHttp from "node:http";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const home = process.env.G3CODE_HOME || NodePath.join(NodeOS.homedir(), ".g3code");
const port = Number(process.env.G3CODE_SERVER_PORT || 37373);
const dataFile = NodePath.join(home, "data.json");
const KEEP_BACKUPS = 3;
const BACKUP_EVERY_MS = 10 * 60 * 1000;
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const KEY_PATTERN = /^t3code:[a-z0-9:_-]{1,80}$/;
const ALLOWED_ORIGINS = new Set(
  ["_t3code://app", "t3code://app", ...(process.env.G3CODE_ALLOWED_ORIGINS || "").split(",")]
    .map((origin) => origin.trim())
    .filter(Boolean),
);
const isAllowedOrigin = (origin) =>
  ALLOWED_ORIGINS.has(origin) || /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(origin);

NodeFS.mkdirSync(home, { recursive: true });

function load() {
  try {
    const parsed = JSON.parse(NodeFS.readFileSync(dataFile, "utf8"));
    if (parsed && typeof parsed === "object" && parsed.keys && typeof parsed.keys === "object") {
      return parsed;
    }
  } catch {}
  return { version: 1, keys: {} };
}

let data = load();
let lastBackupAt = 0;

function save() {
  const now = Date.now();
  if (NodeFS.existsSync(dataFile) && now - lastBackupAt > BACKUP_EVERY_MS) {
    lastBackupAt = now;
    for (let index = KEEP_BACKUPS; index > 1; index -= 1) {
      const older = `${dataFile}.bak${index - 1}`;
      if (NodeFS.existsSync(older)) NodeFS.renameSync(older, `${dataFile}.bak${index}`);
    }
    NodeFS.copyFileSync(dataFile, `${dataFile}.bak1`);
  }
  const temporary = `${dataFile}.tmp`;
  NodeFS.writeFileSync(temporary, JSON.stringify(data, null, 2));
  NodeFS.renameSync(temporary, dataFile);
}

function send(response, status, body, origin) {
  const headers = { "content-type": "application/json", "cache-control": "no-store" };
  if (origin) {
    headers["access-control-allow-origin"] = origin;
    headers["access-control-allow-methods"] = "GET, PUT, DELETE, OPTIONS";
    headers["access-control-allow-headers"] = "content-type";
    headers["access-control-max-age"] = "600";
    headers["vary"] = "Origin";
  }
  response.writeHead(status, headers);
  response.end(body === undefined ? undefined : JSON.stringify(body));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("too large"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

const server = NodeHttp.createServer(async (request, response) => {
  const origin = request.headers.origin;
  if (origin !== undefined && !isAllowedOrigin(origin)) {
    return send(response, 403, { error: "origin not allowed" });
  }
  const allowed = origin;
  if (request.method === "OPTIONS") return send(response, 204, undefined, allowed);
  const url = new URL(request.url || "/", "http://127.0.0.1");
  if (request.method === "GET" && url.pathname === "/health") {
    return send(response, 200, { name: "g3code-server", version: 1 }, allowed);
  }
  if (request.method === "GET" && url.pathname === "/data") {
    return send(response, 200, data, allowed);
  }
  const match = /^\/data\/(.+)$/.exec(url.pathname);
  const key = match ? decodeURIComponent(match[1]) : null;
  if (key === null || !KEY_PATTERN.test(key))
    return send(response, 404, { error: "not found" }, allowed);
  try {
    if (request.method === "PUT") {
      const body = JSON.parse(await readBody(request));
      if (typeof body.value !== "string") return send(response, 400, { error: "value" }, allowed);
      data.keys[key] = { value: body.value, updatedAt: new Date().toISOString() };
      save();
      return send(response, 200, { updatedAt: data.keys[key].updatedAt }, allowed);
    }
    if (request.method === "DELETE") {
      delete data.keys[key];
      save();
      return send(response, 200, {}, allowed);
    }
  } catch {
    return send(response, 400, { error: "bad request" }, allowed);
  }
  return send(response, 405, { error: "method" }, allowed);
});

server.on("error", async (error) => {
  if (error.code === "EADDRINUSE") {
    try {
      const reply = await fetch(`http://127.0.0.1:${port}/health`);
      if ((await reply.json()).name === "g3code-server") {
        console.log(`g3code-server already running on ${port}`);
        process.exit(0);
      }
    } catch {}
  }
  console.error(`g3code-server: ${error.message}`);
  process.exit(1);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`g3code-server on http://127.0.0.1:${port}, data in ${dataFile}`);
});
