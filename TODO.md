# TODO

## High Priority
- [ ] Add unit tests for scanner parsers (gitleaks JSON, semgrep SARIF, trivy JSON, checkov JSON)
- [ ] Add integration tests for ScanService orchestration
- [ ] Create `resources/shield.svg` icon for activity bar

## Medium Priority
- [ ] Add code actions (quick fixes) for common findings (e.g., "Add to .gitignore")
- [ ] Support incremental scan results (merge with previous instead of replace)
- [ ] Add telemetry opt-in for anonymous usage stats
- [ ] Support workspace trust API (disable scanning in untrusted workspaces)

## Low Priority
- [ ] Add finding export (CSV, SARIF, JSON)
- [ ] Add multi-root workspace support
- [ ] Add scanner auto-install commands (e.g., "Install gitleaks")
- [ ] Webview-based finding detail panel with remediation guidance

## Packaging
- [ ] Set up CI/CD for VSIX builds
- [ ] Publish to VS Code Marketplace
- [ ] Create extension icon and marketplace banner
