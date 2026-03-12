# AGH IDE

A VS Code extension that brings security scanning directly into your editor. Detect secrets, code vulnerabilities, dependency risks, and infrastructure misconfigurations without leaving VS Code.

AGH IDE wraps four industry-standard scanners into a unified experience with inline diagnostic highlights, a findings sidebar, policy-as-code evaluation, and optional team sync through an [AuditGitHub](https://github.com/sealmindset/auditgithub) server.

## Features

- **Secrets Detection** -- Find API keys, tokens, passwords, and credentials using [Gitleaks](https://github.com/gitleaks/gitleaks)
- **Static Analysis (SAST)** -- Identify code vulnerabilities and anti-patterns using [Semgrep](https://github.com/semgrep/semgrep)
- **Dependency Scanning (SCA)** -- Discover vulnerable packages using [Trivy](https://github.com/aquasecurity/trivy)
- **Infrastructure as Code** -- Catch IaC misconfigurations using [Checkov](https://github.com/bridgecrewio/checkov)
- **Inline Highlights** -- Findings appear as VS Code diagnostics directly in your code (squiggly underlines, Problems panel)
- **Findings Sidebar** -- Browse results grouped by severity > category > file in a dedicated activity bar panel
- **Scanner Status Panel** -- See which scanners are installed and available at a glance
- **Policy Evaluation** -- Define pass/fail rules in `policy.yaml` and check findings against them
- **Server Sync** -- Push findings to and pull findings from an AuditGitHub server for team visibility
- **Scan on Save** -- Optionally scan files automatically every time you save
- **Custom Scanners** -- Add any CLI tool that outputs SARIF or JSON as a scanner plugin through settings

## Prerequisites

Install the scanner binaries you want to use. AGH IDE works with any combination -- you don't need all four.

| Scanner | Install | What It Scans |
|---------|---------|---------------|
| [Gitleaks](https://github.com/gitleaks/gitleaks) | `brew install gitleaks` | Secrets, API keys, tokens |
| [Semgrep](https://github.com/semgrep/semgrep) | `pip install semgrep` or `brew install semgrep` | Code vulnerabilities (SAST) |
| [Trivy](https://github.com/aquasecurity/trivy) | `brew install trivy` | Dependency vulnerabilities (SCA) |
| [Checkov](https://github.com/bridgecrewio/checkov) | `pip install checkov` | Terraform, CloudFormation, Kubernetes IaC |

AGH IDE checks scanner availability on activation and shows their status in the Scanners panel. Missing scanners are skipped gracefully -- you'll never see errors for tools you haven't installed.

## Installation

### From VSIX (recommended for now)

```bash
# Clone and build
git clone https://github.com/sealmindset/agh-ide.git
cd agh-ide
npm install
npm run build

# Package as VSIX
npx vsce package

# Install in VS Code
code --install-extension agh-ide-0.1.0.vsix
```

### From Source (development)

```bash
git clone https://github.com/sealmindset/agh-ide.git
cd agh-ide
npm install
```

Open the project in VS Code and press `F5` to launch the Extension Development Host with AGH IDE loaded.

Use `npm run watch` for live recompilation during development.

## Usage

### Scan Your Workspace

Open the Command Palette (`Cmd+Shift+P` / `Ctrl+Shift+P`) and run:

- **AGH: Scan Workspace** -- Run all enabled scanners against the entire workspace
- **AGH: Scan Current File** -- Run all enabled scanners against the active file only

You can also:
- Click the **shield icon** in the status bar to scan the workspace
- Right-click in the editor and select **AGH: Scan Current File** from the context menu

### Review Findings

After a scan completes:

1. **Inline highlights** appear in the editor -- squiggly underlines on affected lines, visible in the Problems panel (`Cmd+Shift+M`)
2. **Findings sidebar** (click the shield icon in the activity bar) shows all results organized as:
   ```
   CRITICAL (2)
     Secrets (1)
       config.yaml (1)
         L14: Secret detected: AWS Access Key
     Code Vulnerabilities (1)
       auth.py (1)
         L42: SQL injection via string concatenation
   HIGH (5)
     ...
   ```
3. Click any finding to jump directly to the affected line in the editor
4. Hover over a finding in the sidebar to see its full description and remediation guidance

### Status Bar

The status bar shows a live summary after each scan:

- `AGH` -- No scan results yet
- `AGH: 2C 5H 3M` -- 2 critical, 5 high, 3 medium findings
- Red background = critical findings present
- Yellow background = high findings (no criticals)

### Clear Results

Run **AGH: Clear All Findings** to reset all diagnostics, the sidebar, and the status bar.

## Configuration

All settings are under the `agh-ide` namespace in VS Code settings (`Cmd+,`).

### Scanner Toggles

| Setting | Default | Description |
|---------|---------|-------------|
| `agh-ide.scanners.secrets.enabled` | `true` | Enable/disable Gitleaks |
| `agh-ide.scanners.sast.enabled` | `true` | Enable/disable Semgrep |
| `agh-ide.scanners.deps.enabled` | `true` | Enable/disable Trivy |
| `agh-ide.scanners.iac.enabled` | `true` | Enable/disable Checkov |

### Scanner Binary Paths

If your scanners are installed in non-standard locations, override the paths:

| Setting | Default | Description |
|---------|---------|-------------|
| `agh-ide.scanners.paths.gitleaks` | `gitleaks` | Path to gitleaks binary |
| `agh-ide.scanners.paths.semgrep` | `semgrep` | Path to semgrep binary |
| `agh-ide.scanners.paths.trivy` | `trivy` | Path to trivy binary |
| `agh-ide.scanners.paths.checkov` | `checkov` | Path to checkov binary |

### Behavior

| Setting | Default | Description |
|---------|---------|-------------|
| `agh-ide.scanOnSave` | `false` | Automatically scan files on save |
| `agh-ide.severityFilter` | `info` | Minimum severity to display: `critical`, `high`, `medium`, `low`, or `info` |

### Example Settings

```jsonc
// .vscode/settings.json
{
  "agh-ide.scanners.secrets.enabled": true,
  "agh-ide.scanners.sast.enabled": true,
  "agh-ide.scanners.deps.enabled": false,
  "agh-ide.scanners.iac.enabled": false,
  "agh-ide.scanOnSave": true,
  "agh-ide.severityFilter": "medium",
  "agh-ide.scanners.paths.gitleaks": "/opt/homebrew/bin/gitleaks"
}
```

## Adding Custom Scanners

AGH IDE supports plugging in any CLI tool that outputs **SARIF** or **JSON** through the `agh-ide.scanners.custom` setting. This is how you add scanners beyond the four built-in ones without modifying extension code.

### Custom Scanner Definition

Each custom scanner entry requires:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | Yes | Unique identifier (alphanumeric, dashes). Prefixed with `custom-` internally. |
| `name` | string | Yes | Display name shown in the Scanners panel |
| `command` | string | Yes | The CLI command to execute (binary name or full path) |
| `args` | string[] | Yes | Command-line arguments. Use `${workspaceFolder}` and `${file}` as placeholders. |
| `parser` | string | Yes | Output format: `sarif` or `json` |
| `categories` | string[] | No | Finding categories: `secrets`, `sast`, `sca`, `iac`. Defaults to `["sast"]`. |

### Example: Adding Bandit (Python Security Scanner)

```jsonc
{
  "agh-ide.scanners.custom": [
    {
      "id": "bandit",
      "name": "Bandit",
      "command": "bandit",
      "args": ["-r", "${workspaceFolder}", "-f", "json", "--quiet"],
      "parser": "json",
      "categories": ["sast"]
    }
  ]
}
```

### Example: Adding ESLint Security Plugin

```jsonc
{
  "agh-ide.scanners.custom": [
    {
      "id": "eslint-security",
      "name": "ESLint Security",
      "command": "npx",
      "args": ["eslint", "--format", "json", "${workspaceFolder}"],
      "parser": "json",
      "categories": ["sast"]
    }
  ]
}
```

### Example: Adding a SARIF-Outputting Tool

Any tool that outputs SARIF format works with the `sarif` parser:

```jsonc
{
  "agh-ide.scanners.custom": [
    {
      "id": "codeql",
      "name": "CodeQL",
      "command": "codeql",
      "args": ["database", "analyze", "${workspaceFolder}", "--format=sarif-latest", "--output=/dev/stdout"],
      "parser": "sarif",
      "categories": ["sast"]
    }
  ]
}
```

### JSON Output Format

For the `json` parser, AGH IDE accepts output in any of these shapes:

```jsonc
// Array of findings at the root
[{ "title": "...", "file": "...", "line": 1, "severity": "high" }]

// Object with a results or findings key
{ "results": [{ "title": "...", "file": "...", "line": 1, "severity": "high" }] }
{ "findings": [{ "title": "...", "file": "...", "line": 1, "severity": "high" }] }
```

Supported fields per finding:

| Field | Aliases | Description |
|-------|---------|-------------|
| `title` | `message`, `rule_id` | Finding title (at least one required) |
| `description` | `message` | Detailed description |
| `severity` | -- | `critical`, `high`, `medium`, `low`, or `info` |
| `file` | -- | File path (absolute or relative to workspace) |
| `line` | `start_line` | Starting line number |
| `end_line` | -- | Ending line number |
| `rule_id` | `ruleId` | Scanner rule identifier |
| `cve_id` | `cveId` | CVE identifier |

Custom scanners are hot-reloaded when you change the setting -- no extension restart required.

## Policy Evaluation

AGH IDE supports policy-as-code through a `policy.yaml` file placed in your workspace root. Policies define pass/fail criteria for scan results.

### Policy File Format

```yaml
# policy.yaml

# Fail if any finding meets or exceeds this severity
fail_on: high

# Maximum allowed findings per severity level
max_findings:
  critical: 0
  high: 5
  medium: 20

# Maximum allowed severity per scanner
max_severity:
  gitleaks: info        # no secrets of any severity allowed
  semgrep: medium       # allow medium and below from semgrep
  trivy: high           # allow high and below from trivy

# Require zero secret findings (stricter than max_findings)
require_zero_secrets: true
```

### Running Policy Checks

- **AGH: Check Policy** -- Evaluate current findings against `policy.yaml`
- Policy is also automatically evaluated after every scan if `policy.yaml` exists
- Results appear in the **Policy Status** panel in the sidebar:
  - Green = all rules passed
  - Red = violations listed with details

### Custom Policy Path

Override the default location:

```jsonc
{
  "agh-ide.policy.path": "/path/to/my/security-policy.yaml"
}
```

## AuditGitHub Server Integration

AGH IDE can optionally connect to an [AuditGitHub](https://github.com/sealmindset/auditgithub) server for team-wide security visibility. This enables:

- **Push findings** from your local scans to the central server
- **Pull findings** discovered by other team members or CI/CD pipelines
- **Pull policies** managed centrally by your security team

### Setup

1. **Set the server URL** in VS Code settings:

   ```jsonc
   {
     "agh-ide.server.url": "https://your-auditgithub-server.example.com",
     "agh-ide.server.organizationId": "your-org-id"
   }
   ```

2. **Set your API token** securely using the Command Palette:

   - Run **AGH: Set Server API Token**
   - Enter your token in the password input box
   - The token is stored in your OS keychain via VS Code's SecretStorage API -- it is never written to settings files or disk

3. **Sync with the server**:

   - **AGH: Sync with Server** -- Pushes local findings and merges server findings into your sidebar
   - **AGH: Pull Policies from Server** -- Downloads the organization's `policy.yaml` and saves it to your workspace root

### Token Management

| Command | Description |
|---------|-------------|
| **AGH: Set Server API Token** | Store a new API token securely in the OS keychain |
| **AGH: Remove Server API Token** | Delete the stored token from the keychain |

Tokens are stored using VS Code's [SecretStorage API](https://code.visualstudio.com/api/references/vscode-api#SecretStorage), which delegates to the OS credential store (macOS Keychain, Windows Credential Manager, or libsecret on Linux). They are never stored in plaintext.

### Server API Endpoints

AGH IDE communicates with the following AuditGitHub server endpoints:

| Method | Endpoint | Purpose |
|--------|----------|---------|
| `POST` | `/api/v1/findings/bulk` | Push findings from local scans |
| `GET` | `/api/v1/findings?repository=<name>&status=open` | Pull open findings for a repository |
| `GET` | `/api/v1/policy` | Pull the organization's security policy |

All requests include `Authorization: Bearer <token>` and `X-Organization-ID` headers.

### Standalone Mode

If you don't set a server URL, AGH IDE works entirely offline. All scanning, findings, and policy evaluation happen locally. You can add server integration at any time.

## Commands Reference

All commands are available from the Command Palette (`Cmd+Shift+P` / `Ctrl+Shift+P`):

| Command | Description |
|---------|-------------|
| **AGH: Scan Workspace** | Run all enabled scanners against the workspace |
| **AGH: Scan Current File** | Run all enabled scanners against the active file |
| **AGH: Clear All Findings** | Clear diagnostics, sidebar, and status bar |
| **AGH: Sync with Server** | Push local findings and pull server findings |
| **AGH: Pull Policies from Server** | Download organization policy to `policy.yaml` |
| **AGH: Check Policy** | Evaluate current findings against policy |
| **AGH: List Registered Scanners** | Show all registered scanners and their status |
| **AGH: Show Finding Detail** | Navigate to a finding's location in the editor |
| **AGH: Set Server API Token** | Store API token in OS keychain |
| **AGH: Remove Server API Token** | Delete stored API token |

## Sidebar Panels

AGH IDE adds three panels to the activity bar (shield icon):

| Panel | Description |
|-------|-------------|
| **Findings** | All scan results grouped by severity > category > file. Click to navigate. |
| **Scanners** | Status of all registered scanners (available / not found). |
| **Policy Status** | Policy evaluation results (pass/fail with violation details). |

## Architecture

```
src/
  config/
    settings.ts           # VS Code settings reader + SecretStorage TokenManager
  models/
    finding.ts            # Finding, ScanResult, ScanSummary, PolicyResult types
  scanners/
    base.ts               # Scanner interface and BaseScanner abstract class
    registry.ts           # ScannerRegistry -- register, lookup, availability
    secrets.ts            # Gitleaks scanner implementation
    sast.ts               # Semgrep scanner implementation (SARIF)
    deps.ts               # Trivy scanner implementation
    iac.ts                # Checkov scanner implementation
    custom.ts             # CustomScanner -- wraps any CLI tool via settings
  providers/
    diagnostics.ts        # Maps findings to VS Code DiagnosticCollection
    findingsTree.ts       # TreeDataProvider: severity > category > file > finding
    scannersTree.ts       # TreeDataProvider: scanner availability status
    policyTree.ts         # TreeDataProvider: policy evaluation results
  services/
    scanService.ts        # Orchestrates parallel scanner execution
    policyService.ts      # Loads policy.yaml and evaluates findings
    serverSync.ts         # AuditGitHub server API client (push/pull)
  utils/
    process.ts            # exec() wrapper and commandExists() utility
  extension.ts            # Entry point: registers everything with VS Code
```

### Scanner Plugin Architecture

Every scanner implements the `Scanner` interface:

```typescript
interface Scanner {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly categories: ScanCategory[];  // "secrets" | "sast" | "sca" | "iac"
  readonly binary: string;

  isAvailable(): Promise<boolean>;
  scan(options: ScanOptions): Promise<ScanResult>;
}
```

Built-in scanners extend `BaseScanner`, which provides helper methods (`makeFinding`, `elapsed`). Custom scanners from settings are wrapped by `CustomScanner`, which handles SARIF and JSON output parsing automatically.

The `ScannerRegistry` manages all scanners. Custom scanners are hot-reloaded when settings change -- the registry unregisters old custom scanners and registers new ones without restarting the extension.

## Development

```bash
# Install dependencies
npm install

# Build (production)
npm run build

# Watch mode (auto-rebuild on changes)
npm run watch

# Lint
npm run lint

# Package as VSIX
npm run package
```

### Tech Stack

- **Language:** TypeScript (strict mode)
- **Bundler:** esbuild
- **Target:** VS Code Extension API v1.95+
- **Runtime:** Node.js (VS Code Extension Host)
- **Dependencies:** `yaml` (policy file parsing)

## License

MIT
