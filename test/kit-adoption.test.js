import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.js";

// Pins the responses that the shared worker-meta-kit modules must keep
// producing for this Worker. These assertions held before the Worker moved
// onto the kit and must keep holding after it.

const call = (path, headers = {}) =>
  worker.fetch(new Request(`https://api.atlas-systems.uk${path}`, { headers }), {});

test("/site-pulse/_meta response is unchanged", async () => {
  const res = await call("/site-pulse/_meta");
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("cache-control"), "public, max-age=60");
  assert.equal(res.headers.get("access-control-allow-origin"), "*");
  const body = await res.json();
  assert.deepEqual(Object.keys(body), ["status", "name", "description", "version", "endpoints", "source"]);
  assert.equal(body.status, "live");
  assert.equal(body.name, "site-pulse");
  assert.equal(body.version, "1.0.0");
  assert.equal(body.endpoints.length, 4);
});

test("/site-pulse/health reflects an allowlisted origin and nothing else", async () => {
  for (const origin of [
    "https://atlas-systems.uk",
    "https://www.atlas-systems.uk",
    "https://status.atlas-systems.uk",
  ]) {
    const res = await call("/site-pulse/health", { origin });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), origin);
    assert.equal(res.headers.get("vary"), "Origin");
    assert.deepEqual(await res.json(), { ok: true, service: "site-pulse" });
  }
});

test("/site-pulse/health gives other origins no CORS grant", async () => {
  for (const headers of [{ origin: "https://evil.example" }, { origin: "null" }, {}]) {
    const res = await call("/site-pulse/health", headers);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("access-control-allow-origin"), null);
    assert.equal(res.headers.get("vary"), "Origin");
  }
});

test("non-GET still answers 405 with Allow: GET", async () => {
  const res = await worker.fetch(new Request("https://api.atlas-systems.uk/site-pulse", { method: "POST" }), {});
  assert.equal(res.status, 405);
  assert.equal(res.headers.get("allow"), "GET");
});
