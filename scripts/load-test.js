#!/usr/bin/env node
// Fires concurrent signed webhooks at a running instance and reports latency
// percentiles for the ingest response (202/200) — this measures the
// synchronous ack path, not end-to-end job completion, since that's what a
// producer hitting this API actually waits on.
//
// Usage:
//   node scripts/load-test.js <tenantId> [secret] [totalRequests] [concurrency]
//
// Env overrides:
//   API_URL   default http://localhost:3000
//   SOURCE    default generic
//   EVENT_TYPE default order.created
"use strict";

const http = require("node:http");
const https = require("node:https");
const { createHmac, randomUUID } = require("node:crypto");
const { performance } = require("node:perf_hooks");

const tenantId = process.argv[2];
if (!tenantId) {
  console.error("Usage: node scripts/load-test.js <tenantId> [secret] [totalRequests] [concurrency]");
  process.exit(1);
}
const secret = process.argv[3] ?? "dev-secret";
const totalRequests = Number(process.argv[4] ?? 200);
const concurrency = Number(process.argv[5] ?? 20);
const apiUrl = new URL(process.env.API_URL ?? "http://localhost:3000");
const source = process.env.SOURCE ?? "generic";
const eventType = process.env.EVENT_TYPE ?? "order.created";
const client = apiUrl.protocol === "https:" ? https : http;

function sendOne(index) {
  const body = JSON.stringify({ orderId: `load-${index}-${randomUUID()}`, total: 100 + index });
  const signature = createHmac("sha256", secret).update(body).digest("hex");
  const path = `/ingest/${tenantId}/${source}`;

  return new Promise((resolve) => {
    const start = performance.now();
    const req = client.request(
      {
        hostname: apiUrl.hostname,
        port: apiUrl.port,
        path,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(body),
          "X-Webhook-Signature": signature,
          "X-Event-Type": eventType,
          "X-Idempotency-Key": `load-${index}-${randomUUID()}`,
        },
      },
      (res) => {
        res.resume();
        res.on("end", () => {
          resolve({ status: res.statusCode, latencyMs: performance.now() - start });
        });
      },
    );
    req.on("error", (err) => {
      resolve({ status: 0, latencyMs: performance.now() - start, error: err.message });
    });
    req.write(body);
    req.end();
  });
}

function percentile(sorted, p) {
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

async function runPool(size, tasks) {
  const results = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const i = next++;
      results[i] = await tasks[i]();
    }
  }
  await Promise.all(Array.from({ length: Math.min(size, tasks.length) }, worker));
  return results;
}

async function main() {
  console.log(`Sending ${totalRequests} requests at concurrency ${concurrency} to ${apiUrl.origin}${"/ingest/" + tenantId + "/" + source}`);
  const tasks = Array.from({ length: totalRequests }, (_, i) => () => sendOne(i));
  const wallStart = performance.now();
  const results = await runPool(concurrency, tasks);
  const wallMs = performance.now() - wallStart;

  const accepted = results.filter((r) => r.status === 202 || r.status === 200);
  const failed = results.filter((r) => r.status !== 202 && r.status !== 200);
  const latencies = accepted.map((r) => r.latencyMs).sort((a, b) => a - b);

  console.log(`\nWall time: ${wallMs.toFixed(0)}ms (${(totalRequests / (wallMs / 1000)).toFixed(1)} req/s)`);
  console.log(`Accepted: ${accepted.length}/${totalRequests}  Failed: ${failed.length}`);
  if (latencies.length > 0) {
    console.log(
      `Latency (ms) — p50: ${percentile(latencies, 50).toFixed(1)}  p90: ${percentile(latencies, 90).toFixed(1)}  ` +
        `p95: ${percentile(latencies, 95).toFixed(1)}  p99: ${percentile(latencies, 99).toFixed(1)}  max: ${latencies[latencies.length - 1].toFixed(1)}`,
    );
  }
  if (failed.length > 0) {
    const byStatus = failed.reduce((acc, r) => {
      const key = r.error ? `error: ${r.error}` : `status ${r.status}`;
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {});
    console.log("Failures:", byStatus);
  }
}

main();
