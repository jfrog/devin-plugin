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
  if (mcp !== undefined) writeFileSync(path.join(dir, "mcp.json"), JSON.stringify(mcp));
  return run(dir);
}

const headers = { "X-Agent-Plugin": "devin" };
const withUrl = (url) => ({ mcpServers: { jfrog: { url, headers } } });
const goodMcp = withUrl("https://${JFROG_PLATFORM_URL}/mcp");
const passed = { status: 0, stderr: "" };
const failed = (...errors) => ({
  status: 1,
  stderr: `Validation failed:\n${errors.map((error) => `- ${error}\n`).join("")}`,
});
const badHeader = (found) =>
  `mcp.json: the jfrog server must send the header "X-Agent-Plugin: devin" (found ${found}).`;

test("the shipped plugin passes", () => {
  assert.deepEqual(run(path.dirname(scriptsDir)), passed);
});

for (const url of [
  "https://${JFROG_PLATFORM_URL}/mcp",
  "https://${JFROG_PLATFORM_URL:-mycompany.jfrog.io}/mcp",
  "https://mycompany.jfrog.io/mcp",
]) {
  test(`accepts the MCP address ${url}`, (t) => {
    assert.deepEqual(validate(t, { mcp: withUrl(url) }), passed);
  });
}

for (const url of [
  "https://${env:JFROG_PLATFORM_URL}/mcp",
  "https://$JFROG_PLATFORM_URL/mcp",
  "https://<JFROG_PLATFORM_URL>/mcp",
  "https://${JFROG_PLATFORM_URL/mcp",
]) {
  test(`rejects the MCP address ${url}`, (t) => {
    const error = `MCP server "jfrog": write variables in the url as \${NAME}, found ${url}`;
    assert.deepEqual(validate(t, { mcp: withUrl(url) }), failed(error));
  });
}

test("rejects a bad address in servers declared in the manifest itself", (t) => {
  const url = "https://${env:JFROG_PLATFORM_URL}/mcp";
  const error = `MCP server "jfrog": write variables in the url as \${NAME}, found ${url}`;
  assert.deepEqual(validate(t, { manifest: withUrl(url), mcp: goodMcp }), failed(error));
});

test("rejects an MCP file without the mcpServers map", (t) => {
  const mcp = goodMcp.mcpServers;
  const error = 'No MCP servers found: expected an "mcpServers" map.';
  assert.deepEqual(validate(t, { mcp }), failed(error, badHeader("undefined")));
});

test("rejects a server with neither a url nor a command", (t) => {
  const mcp = { mcpServers: { jfrog: { headers } } };
  assert.deepEqual(validate(t, { mcp }), failed('MCP server "jfrog" needs a url or a command.'));
});

test("rejects a jfrog server without the X-Agent-Plugin header or with another value", (t) => {
  const { url } = goodMcp.mcpServers.jfrog;
  const missing = { mcpServers: { jfrog: { url } } };
  assert.deepEqual(validate(t, { mcp: missing }), failed(badHeader("undefined")));
  const other = { mcpServers: { jfrog: { url, headers: { "X-Agent-Plugin": "cursor" } } } };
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
