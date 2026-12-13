# JFrog Plugin for Devin

JFrog plugin for [Devin](https://devin.ai/): JFrog Platform skills for artifact management, security scanning, and supply-chain workflows, plus the JFrog Platform MCP server (remote HTTP + OAuth).

> Skills from [jfrog/jfrog-skills](https://github.com/jfrog/jfrog-skills) (pin in [`.github/scripts/sync-skills-vendor.json`](.github/scripts/sync-skills-vendor.json)) and a bundled JFrog MCP entry. Plugin releases are tagged on GitHub — do not duplicate version numbers here.

> **Preview Notice:** This Plugin is in preview and licensed under the Apache License 2.0. For clarity: This software is provided "as-is" without warranty of any kind, and without support obligations or service level commitments. Behavior, APIs, conventions, and structure may change without notice between releases. JFrog makes no guarantees of backward compatibility during the preview release cycle. Use in production environments is at your own risk.

## Skills

| Skill | Description |
| --- | --- |
| `jfrog` | JFrog Platform operations via CLI and APIs (Artifactory, Xray, access, projects, and more). |
| `jfrog-init` | Plugin readiness / setup (detect CLI, config, MCP, and related bootstrap steps). |
| `jfrog-mcp-management` | Install, list, and remove MCP servers through JFrog Agent Guard; browse the JFrog MCP catalog. |
| `jfrog-ai-catalog-skills` | Discover, install, manage, and publish agent skills from the JFrog AI Catalog via `jf skills` and Agent Guard. |
| `jfrog-setup-package-managers` | Bind package managers (npm, pip, Maven, Go, and more) to JFrog Artifactory via `jf setup`. |
| `jfrog-reference-architecture` | JFrog Platform topology, sizing, deployment patterns, and multi-site guidance. |
| `jfrog-package-curation` | Check package safety and download via Artifactory. |

After install, Devin exposes them as `/jfrog:<skill-name>` (for example `/jfrog:jfrog-mcp-management`).

Skill content is vendored under `skills/` — see [VENDOR.md](VENDOR.md).

## JFrog MCP

The plugin registers this MCP server (declared in `mcp.json` and referenced from `.devin-plugin/plugin.json`):

```json
{
  "mcpServers": {
    "jfrog": {
      "url": "https://${env:JFROG_PLATFORM_URL}/mcp"
    }
  }
}
```

- Auth is **OAuth** against your JFrog Platform — no access token is stored in the plugin.
- Set `JFROG_PLATFORM_URL` (host only, for example `mycompany.jfrog.io`) in the environment that launches Devin CLI / Devin Local so `${env:JFROG_PLATFORM_URL}` resolves.
- On first use, authenticate if prompted, or run: `devin mcp login jfrog`
- Plugin MCP tools are available in-session; they may not appear in the MCP settings UI yet.

## Prerequisites

- **Devin CLI** — see [Devin docs](https://docs.devin.ai/)
- **Devin CLI plugins enabled** for your organization (`devin plugins install` must be allowed)
- **`JFROG_PLATFORM_URL`** — JFrog platform host only (no `https://`, no trailing `/`). Required for the bundled MCP entry.
- **Agent Package Resolution runtime** — `node` (18+) and the `jf` CLI on `PATH`, plus a configured JFrog server (`jf config add`). Without them the SessionStart hook injects a not-ready notice instead of routing.
- **Skill runtime** (when using the skills) — `jf` CLI, `jq`, and `curl` on `PATH`, plus a configured JFrog instance (`jf config add`). See [jfrog-skills requirements](https://github.com/jfrog/jfrog-skills/blob/main/README.md#requirements).

## Installation

```bash
devin plugins install jfrog/devin-plugin -y
```

Then, in a Devin session, run initialization:

```text
/jfrog:jfrog-init
```

`jfrog-init` checks the JFrog CLI, server config, MCP registration, project
resolution, and AI Catalog entitlement, and walks you through anything missing.
Restart Devin afterwards so the MCP entry reloads.

`JFROG_PLATFORM_URL` must be set in the environment that launches Devin **before**
you start the session, because `mcp.json` resolves `${env:JFROG_PLATFORM_URL}` at
launch. Setting it mid-session, or setting other JFrog variables afterwards, does
not repair a failed initialization — fix the reported step and re-run
`/jfrog:jfrog-init`.

## Verify

```bash
devin plugins list
devin plugins info jfrog
```

`devin plugins info jfrog` should list the skills above and an MCP server named `jfrog`.

In a Devin CLI or Devin Local session:

```text
/mcp
```

Confirm `jfrog` is listed (and Connected after OAuth). Ask the agent to list tools for `jfrog` — it should expose at least one tool.

Verification is a required install step, not a troubleshooting fallback.

## Recovery

If a check above fails, re-run `/jfrog:jfrog-init` after fixing the step it
reports, then restart Devin.

| Symptom | Do this | Do **not** do this |
| --- | --- | --- |
| MCP missing after install | Confirm `JFROG_PLATFORM_URL` is set in the **launch** environment, re-run `/jfrog:jfrog-init`, complete `devin mcp login jfrog`, restart Devin, then `/mcp`. | Assume changing env vars mid-session will register MCP. |
| `/jfrog:jfrog-init` stopped at CLI/auth | Follow the skill prompt, then **re-run `/jfrog:jfrog-init`**. | Skip init and only export env vars. |
| Host placeholder unresolved | Set `JFROG_PLATFORM_URL` before starting Devin, restart, re-run init. | Change the variable after Devin is already running. |

## Agent Package Resolution (Preview)

> **Preview Notice:** This feature is in preview and licensed under the Apache License 2.0. For clarity: This software is provided "as-is" without warranty of any kind, and without support obligations or service level commitments. Behavior, APIs, conventions, and structure may change without notice between releases. JFrog makes no guarantees of backward compatibility during the preview release cycle. Use in production environments is at your own risk.

The plugin can route the packages your Devin agent installs (npm, PyPI, Maven, Go, Docker, Helm, and NuGet) through your organization's JFrog Artifactory instead of public registries. A `SessionStart` hook in [`hooks.json`](hooks.json) injects the routing policy into the session's context.

Agent Package Resolution is in preview. The shipped template enables it with empty repository bindings (nothing is routed until Consent Enable or an admin adds `defaultGlobalRepos`). To get started:

- **Users:** see the [User Guide](docs/package-resolution-user-guide.md).
- **Admins:** see the [Admin Guide](docs/package-resolution-admin-guide.md).

Run `/hooks` in a Devin session to confirm the JFrog `SessionStart` command is loaded. In **Devin cloud sessions** the hook runs in the background on the session VM, so the agent receives the policy on its next turn; the VM needs `node`, the `jf` CLI, and a configured JFrog server.

### Usage

When Agent Package Resolution is enabled and configured, no special prompt syntax is required. Ask the agent to install or use a package as you normally would, and the plugin routes supported package operations through your organization's Artifactory.

| Ask the agent…                         | What happens                                                             |
| -------------------------------------- | ------------------------------------------------------------------------ |
| "Add `lodash` to this project."        | Resolves the npm package through the configured Artifactory repository.  |
| "Add Excel file import to this app."   | The agent selects a suitable package and resolves it through the configured Artifactory repository. |
| "Pull the `alpine` Docker image."      | Pulls the image through the configured Artifactory Docker repository.    |

## Plugin telemetry

The plugin reports small events so JFrog can count installs per harness and version and
see which JFrog skills and other parts of the plugin are used. This is separate from JFrog
CLI usage reporting; each has its own switch.

**When it runs.** From a hidden background process that never delays the session and prints
nothing. At session start, at most one install event per session: `install` the first time,
`update` after the plugin or hooks version changes, otherwise `active` at most once a day.
Some JFrog skills may also report a small usage event while they run, sometimes by having
the agent run one short command, and so may Agent Package Resolution while you set it up
or repair it; the event is sent the same way, in the background.

**What it sends.** An install event: the event type, a random install ID (one per OS user),
the harness, the plugin and hooks versions (on `update`, also the previous ones), the OS
family, how the JFrog Platform URL was found, and a reason code. A usage event: what sent
it (for example, a skill) and its name, its progress and outcome, a random run ID, the same
install ID, the harness, the skills and plugin versions, and the OS family. When an event
goes to the JFrog endpoint below, it also carries your JFrog Platform's host name (without
the port), if there is one. Neither sends prompts, code, file paths, usernames, emails or
tokens. When the JFrog CLI has a server for your JFrog Platform, the event is sent through
it with that server's sign-in, and your JFrog Platform stores a hashed user ID with it.

**Where it goes.** Your JFrog Platform first (`telemetry.jpdUrl` in
`~/.jfrog/agents-conf.json`, `JFROG_URL`, `JF_URL`, or the JFrog CLI default server). If
none is found, or your JFrog Platform can't be reached or turns the event away (other than
with 400, 413, 422 or 429, which drop it), it goes to a JFrog endpoint in the EU
(`https://pluginmetrics.jfrog.io`). The anonymous send honors `HTTPS_PROXY` and
`NO_PROXY`.

**Local files.** `~/.jfrog/telemetry/` (install ID, run ID, per-harness receipt and backoff
state). In an agent's sandbox, usage events that can't be sent wait in a per-user temp
folder (`jfrog-telemetry-<uid>`; at most 200, up to 30 days) until the next session starts
send them.

**Turn it off.** Set any one of `JF_AGENT_TELEMETRY_DISABLE=1`, `DO_NOT_TRACK=1`, or
`"telemetry": { "enabled": false }` in `~/.jfrog/agents-conf.json`. With telemetry off, no
install or usage event is sent and no background process starts.

Full details: [Plugin telemetry](docs/plugin-telemetry.md).

## Skill telemetry

Some JFrog skills report a small usage event while they run, so JFrog can see which skills
are used and where a run stops. Today `jfrog-init` and `jfrog-setup-package-managers`
report. This is separate from JFrog CLI usage reporting; each has its own switch.

**When it runs.** When a reporting skill starts, as it passes its main steps, and when it
ends, sometimes by having the agent run one short command
(`node …/scripts/jfrog-telemetry.mjs report …`). The event is sent from a hidden background
process that never delays the agent and prints nothing.

**What it sends.** What sent it (for example, a skill) and its name, its progress and
outcome, a random run ID, a random install ID (one per OS user), the coding agent, the
skills and plugin versions, and the OS family. When the event goes to the JFrog endpoint
below, it also carries your JFrog Platform's host name (without the port), if there is one.
It does not send prompts, code, file paths, usernames, emails or tokens. When the JFrog CLI
has a server for your JFrog Platform, the event is sent through it with that server's
sign-in, and your JFrog Platform stores a hashed user ID with it.

**Where it goes.** Your JFrog Platform first (`telemetry.jpdUrl` in
`~/.jfrog/agents-conf.json`, `JFROG_URL`, `JF_URL`, or the JFrog CLI default server). If
none is found, or your JFrog Platform can't be reached or turns the event away (other than
with 400, 413, 422 or 429, which drop it), it goes to a JFrog endpoint in the EU
(`https://pluginmetrics.jfrog.io`). The anonymous send honors `HTTPS_PROXY` and
`NO_PROXY`.

**Local files.** `~/.jfrog/telemetry/` (install ID, run ID and backoff state) and
`~/.jfrog/logs/agent-hooks.log`. An event that can't be sent is dropped. In an agent's
sandbox that blocks writes to `~/.jfrog`, it waits instead in a per-user temp folder
(`jfrog-telemetry-<uid>`; at most 200, up to 30 days). This plugin doesn't send that folder
itself: a JFrog plugin with session hooks on the same machine (Claude Code, Cursor, VS Code
or Codex) sends it at its session start; otherwise it stays until the OS clears its temp
files.

**Turn it off.** Set any one of `JF_AGENT_TELEMETRY_DISABLE=1`, `DO_NOT_TRACK=1` (any value
except empty, `0` or `false` also works), or `"telemetry": { "enabled": false }` in
`~/.jfrog/agents-conf.json`. With telemetry off, no event is sent and no background process
starts.

## Repository layout

```
devin-plugin/
├── .devin-plugin/plugin.json
├── mcp.json                  # JFrog Platform MCP (remote HTTP + OAuth)
├── hooks.json                # SessionStart hook (Agent Package Resolution)
├── modules/                  # vendored from jfrog-agent-hooks (do not hand-edit)
├── docs/                     # Agent Package Resolution guides and plugin telemetry
├── skills/
│   ├── jfrog/
│   ├── jfrog-init/
│   ├── jfrog-mcp-management/
│   ├── jfrog-ai-catalog-skills/
│   ├── jfrog-setup-package-managers/
│   ├── jfrog-reference-architecture/
│   └── jfrog-package-curation/
├── .github/scripts/          # sync-skills and sync-modules vendoring
├── LICENSE
├── README.md
└── VENDOR.md
```

### Updating the vendored modules

The `modules/` tree is vendored from GHE `jfrog-agent-hooks` at the pin in
[`.github/scripts/sync-modules-vendor.json`](.github/scripts/sync-modules-vendor.json).
Automated `chore/sync-modules-v*` PRs replace that tree and bump the plugin version. To refresh locally:

```bash
JFROG_AGENT_HOOKS_PATH=/path/to/jfrog-agent-hooks node .github/scripts/sync-modules.mjs
```

Do not hand-edit files under `modules/`. `hooks.json` is owned by this repo and is not part of the vendor slice.

## Validate locally

```bash
node scripts/validate-devin-plugin.mjs
```

## Releasing

Bump `version` in [`.devin-plugin/plugin.json`](.devin-plugin/plugin.json) in the PR. After it merges to `main`, the [release workflow](.github/workflows/release.yml) validates the forward version bump and creates the GitHub release and tag.

## License

Apache License 2.0 — see [LICENSE](LICENSE).
