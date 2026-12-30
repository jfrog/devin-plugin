#!/usr/bin/env node

// Copyright (c) JFrog Ltd. 2026
// Licensed under the Apache License, Version 2.0
// https://www.apache.org/licenses/LICENSE-2.0

import { promises as fs } from "node:fs";
import path from "node:path";
import process from "node:process";

const repoRoot = process.cwd();
const errors = [];
const warnings = [];

const pluginNamePattern = /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/;

function addError(message) {
  errors.push(message);
}

function addWarning(message) {
  warnings.push(message);
}

async function pathExists(targetPath) {
  try {
    await fs.access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function readJsonFile(filePath, context) {
  let raw;
  try {
    raw = await fs.readFile(filePath, "utf8");
  } catch {
    addError(`${context} is missing: ${filePath}`);
    return null;
  }

  try {
    return JSON.parse(raw);
  } catch (error) {
    addError(`${context} contains invalid JSON (${filePath}): ${error.message}`);
    return null;
  }
}

function normalizeNewlines(content) {
  return content.replace(/\r\n/g, "\n");
}

function extractFrontmatterBlock(content) {
  const normalized = normalizeNewlines(content);
  if (!normalized.startsWith("---\n")) {
    return null;
  }
  const closingIndex = normalized.indexOf("\n---\n", 4);
  if (closingIndex === -1) {
    return null;
  }
  return normalized.slice(4, closingIndex);
}

async function validateSkillFile(filePath, pluginName) {
  const content = await fs.readFile(filePath, "utf8");
  const relativeFile = path.relative(repoRoot, filePath);
  const block = extractFrontmatterBlock(content);
  if (!block) {
    addError(`${pluginName}: skill missing YAML frontmatter: ${relativeFile}`);
    return;
  }
  if (!/^name:\s+/m.test(block)) {
    addError(`${pluginName}: skill missing "name" in frontmatter: ${relativeFile}`);
  }
  if (!/^description:\s+/m.test(block)) {
    addError(`${pluginName}: skill missing "description" in frontmatter: ${relativeFile}`);
  }
}

async function validateSkills(pluginDir, pluginName) {
  const skillsDir = path.join(pluginDir, "skills");
  if (!(await pathExists(skillsDir))) {
    addWarning(`${pluginName}: no skills/ directory`);
    return;
  }
  const entries = await fs.readdir(skillsDir, { withFileTypes: true });
  let foundSkill = false;
  for (const entry of entries) {
    if (!entry.isDirectory()) {
      continue;
    }
    const skillMd = path.join(skillsDir, entry.name, "SKILL.md");
    if (await pathExists(skillMd)) {
      foundSkill = true;
      await validateSkillFile(skillMd, pluginName);
    }
  }
  if (!foundSkill) {
    addError(`${pluginName}: no skills/*/SKILL.md found under ${path.relative(repoRoot, skillsDir)}`);
  }
}

// Devin loads a root hooks.json: a bare event map. Every command that runs a
// script under ${DEVIN_PLUGIN_ROOT} must point at a file this repo ships;
// Devin tracks the default branch, so a missing script would reach users.
async function validateHooks(pluginDir) {
  const hooksPath = path.join(pluginDir, "hooks.json");
  if (!(await pathExists(hooksPath))) return;
  const hooks = await readJsonFile(hooksPath, "Hooks (hooks.json)");
  if (!hooks) return;
  if (typeof hooks !== "object" || Array.isArray(hooks) || "hooks" in hooks) {
    addError(`hooks.json must be a bare event map (no "hooks" wrapper).`);
    return;
  }
  for (const [event, groups] of Object.entries(hooks)) {
    if (!Array.isArray(groups)) {
      addError(`hooks.json: "${event}" must be an array of matcher groups.`);
      continue;
    }
    for (const group of groups) {
      for (const hook of group?.hooks ?? []) {
        if (hook?.type !== "command" || typeof hook.command !== "string") {
          addError(`hooks.json: "${event}" has a hook without a command string.`);
          continue;
        }
        for (const m of hook.command.matchAll(/\$\{DEVIN_PLUGIN_ROOT\}\/([^"'\s]+)/g)) {
          if (!(await pathExists(path.join(pluginDir, m[1])))) {
            addError(`hooks.json: "${event}" runs ${m[1]}, which does not exist in this repo.`);
          }
        }
      }
    }
  }
}

async function validateLogo(pluginDir, logo) {
  if (logo === undefined || /^https?:\/\//.test(logo)) return;
  if (!(await pathExists(path.join(pluginDir, String(logo))))) {
    addError(`"logo" in plugin.json points to a missing file: ${logo}`);
  }
}

// Devin documents only ${NAME} and ${NAME:-default} in a plugin's MCP address: the
// MCP server's Server URL box fills them in cloud sessions. Our other plugins use other spellings,
// so anything left that looks like a variable is an error.
async function validateMcpServers(pluginDir, declared) {
  let servers = declared;
  if (typeof declared === "string") {
    const mcp = await readJsonFile(path.join(pluginDir, declared), "MCP config");
    if (!mcp) return;
    servers = mcp.mcpServers;
  }
  const entries = Object.entries(servers ?? {});
  if (entries.length === 0) {
    addError(`No MCP servers found: expected an "mcpServers" map.`);
  }
  for (const [name, server] of entries) {
    if (server?.command) continue;
    if (typeof server?.url !== "string") {
      addError(`MCP server "${name}" needs a url or a command.`);
      continue;
    }
    const rest = server.url.replace(/\$\{[A-Za-z_][A-Za-z0-9_]*(:-[^}]*)?\}/g, "");
    if (/[${}<>]/.test(rest)) {
      addError(`MCP server "${name}": write variables in the url as \${NAME}, found ${server.url}`);
    }
  }
}

// The jfrog MCP entry marks its calls with one fixed header, so the JFrog MCP
// server can tell them from hand-added entries. Never change the value: the
// JFrog MCP server would count it as "other".
async function validateMcpHeader(pluginDir) {
  const mcp = await readJsonFile(path.join(pluginDir, "mcp.json"), "MCP config (mcp.json)");
  if (!mcp) return;
  const value = mcp.mcpServers?.jfrog?.headers?.["X-Agent-Plugin"];
  if (value !== "devin") {
    addError(`mcp.json: the jfrog server must send the header "X-Agent-Plugin: devin" (found ${JSON.stringify(value)}).`);
  }
}

async function main() {
  const manifestPath = path.join(repoRoot, ".devin-plugin", "plugin.json");
  const pluginManifest = await readJsonFile(manifestPath, "Plugin manifest (.devin-plugin/plugin.json)");
  if (!pluginManifest) {
    summarizeAndExit();
    return;
  }

  const pluginName = pluginManifest.name || "plugin";
  if (typeof pluginManifest.name !== "string" || !pluginNamePattern.test(pluginManifest.name)) {
    addError(
      `"name" in plugin.json must be lowercase and use only alphanumerics, hyphens, and periods.`
    );
  }

  await validateSkills(repoRoot, pluginName);
  await validateHooks(repoRoot);
  await validateLogo(repoRoot, pluginManifest.logo);
  await validateMcpServers(repoRoot, pluginManifest.mcpServers);
  await validateMcpHeader(repoRoot);

  summarizeAndExit();
}

function summarizeAndExit() {
  if (warnings.length > 0) {
    console.log("Warnings:");
    for (const warning of warnings) {
      console.log(`- ${warning}`);
    }
    console.log("");
  }

  if (errors.length > 0) {
    console.error("Validation failed:");
    for (const error of errors) {
      console.error(`- ${error}`);
    }
    process.exit(1);
  }

  console.log("Validation passed.");
}

await main();
