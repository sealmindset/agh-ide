# Changelog

All notable changes to AGH IDE will be documented in this file.

## [0.1.0] - 2026-03-11

### Added
- Multi-scanner support: gitleaks (secrets), semgrep (SAST), trivy (SCA), checkov (IaC)
- Inline diagnostic highlights in the editor for all findings
- Findings sidebar panel grouped by severity > category > file
- Scanner availability status panel
- Policy evaluation from workspace `policy.yaml`
- Server sync: push findings, pull findings, pull policies from AuditGitHub server
- Scan on save (opt-in via `agh-ide.scanOnSave` setting)
- Custom scanner plugin support via `agh-ide.scanners.custom` settings
- Severity filtering via `agh-ide.severityFilter` setting
- Secure API token storage via VS Code SecretStorage (OS keychain)
- Set/remove token commands (`AGH: Set Server API Token`, `AGH: Remove Server API Token`)
- Configurable scanner binary paths
