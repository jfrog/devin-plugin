// Copyright (c) JFrog Ltd. 2026
// Licensed under the Apache License, Version 2.0
// https://www.apache.org/licenses/LICENSE-2.0

import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scriptsDir = path.dirname(fileURLToPath(import.meta.url));
const validator = path.join(scriptsDir, "validate-devin-plugin.mjs");

function run(cwd) {
  const { status, stderr } = spawnSync(process.execPath, [validator], { cwd, encoding: "utf8" });
  return { status, stderr };
}

// Runs the validator on a minimal plugin with the given manifest fields and mcp.json.
function validate(t, { manifest = {}, mcp }) {
  const dir = mkdtempSync(path.join(tmpdir(), "devin-plugin-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(path.join(dir, ".devin-plugin"));
  mkdirSync(path.join(dir, "assets"));
  writeFileSync(path.join(dir, "assets/logo.svg"), "<svg/>");
  writeFileSync(
    path.join(dir, ".devin-plugin/plugin.json"),
    JSON.stringify({ name: "jfrog", mcpServers: "mcp.json", ...manifest })
  );
  writeFileSync(path.join(dir, "mcp.json"), JSON.stringify(mcp));
  return run(dir);
}

const withHeaders = (headers) => ({
  mcpServers: { jfrog: { url: "https://mycompany.jfrog.io/mcp", headers } },
});
const goodMcp = withHeaders({ "X-Agent-Plugin": "devin" });
const passed = { status: 0, stderr: "" };
const failed = (error) => ({ status: 1, stderr: `Validation failed:\n- ${error}\n` });
const badHeader = (found) =>
  `mcp.json: the jfrog server must send the header "X-Agent-Plugin: devin" (found ${found}).`;

test("the shipped plugin passes", () => {
  assert.deepEqual(run(path.dirname(scriptsDir)), passed);
});

test("rejects a jfrog server without the X-Agent-Plugin header or with another value", (t) => {
  assert.deepEqual(validate(t, { mcp: withHeaders(undefined) }), failed(badHeader("undefined")));
  const other = withHeaders({ "X-Agent-Plugin": "cursor" });
  assert.deepEqual(validate(t, { mcp: other }), failed(badHeader('"cursor"')));
});

test("accepts a logo file that exists and a logo URL", (t) => {
  for (const logo of ["assets/logo.svg", "https://example.com/logo.svg"]) {
    assert.deepEqual(validate(t, { manifest: { logo }, mcp: goodMcp }), passed);
  }
});

test("rejects a logo file that does not exist", (t) => {
  const manifest = { logo: "assets/missing.svg" };
  const error = '"logo" in plugin.json points to a missing file: assets/missing.svg';
  assert.deepEqual(validate(t, { manifest, mcp: goodMcp }), failed(error));
});
