import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";

import { ScannerRegistry } from "./scanners/registry";
import { SecretsScanner } from "./scanners/secrets";
import { SastScanner } from "./scanners/sast";
import { DepsScanner } from "./scanners/deps";
import { IacScanner } from "./scanners/iac";
import { CustomScanner } from "./scanners/custom";

import { DiagnosticsProvider } from "./providers/diagnostics";
import { FindingsTreeProvider } from "./providers/findingsTree";
import { ScannersTreeProvider } from "./providers/scannersTree";
import { PolicyTreeProvider } from "./providers/policyTree";

import { ScanService } from "./services/scanService";
import { PolicyService } from "./services/policyService";
import { ServerSyncService } from "./services/serverSync";

import { Finding } from "./models/finding";
import { getSettings, TokenManager } from "./config/settings";

let outputChannel: vscode.OutputChannel;

export function activate(context: vscode.ExtensionContext) {
  outputChannel = vscode.window.createOutputChannel("AGH IDE");
  outputChannel.appendLine("AGH IDE activating...");

  // --- Scanner Registry ---
  const registry = new ScannerRegistry(outputChannel);
  registry.register(new SecretsScanner());
  registry.register(new SastScanner());
  registry.register(new DepsScanner());
  registry.register(new IacScanner());

  // Register custom scanners from settings
  const settings = getSettings();
  for (const def of settings.scanners.custom) {
    registry.register(new CustomScanner(def));
  }

  // --- Providers ---
  const diagnostics = new DiagnosticsProvider();
  const findingsTree = new FindingsTreeProvider();
  const scannersTree = new ScannersTreeProvider(registry);
  const policyTree = new PolicyTreeProvider();

  // --- Services ---
  const scanService = new ScanService(registry, outputChannel);
  const policyService = new PolicyService();
  const tokenManager = new TokenManager(context);
  const serverSync = new ServerSyncService(outputChannel, tokenManager);

  // --- Register Tree Views ---
  vscode.window.registerTreeDataProvider("agh-ide.findings", findingsTree);
  vscode.window.registerTreeDataProvider("agh-ide.scanners", scannersTree);
  vscode.window.registerTreeDataProvider("agh-ide.policy", policyTree);

  // Refresh scanner availability on activation
  scannersTree.refresh();

  // --- Status Bar ---
  const statusBar = vscode.window.createStatusBarItem(
    vscode.StatusBarAlignment.Left,
    100
  );
  statusBar.command = "agh-ide.scanWorkspace";
  statusBar.text = "$(shield) AGH";
  statusBar.tooltip = "AGH IDE -- Click to scan";
  statusBar.show();
  context.subscriptions.push(statusBar);

  // --- Helper: process scan results ---
  function processScanResults(findings: Finding[]): void {
    diagnostics.update(findings);
    findingsTree.update(findings);

    // Update status bar
    const summary = findingsTree.getSummary();
    if (summary) {
      const { critical, high, medium } = summary.bySeverity;
      statusBar.text = `$(shield) AGH: ${critical}C ${high}H ${medium}M`;
      statusBar.backgroundColor =
        critical > 0
          ? new vscode.ThemeColor("statusBarItem.errorBackground")
          : high > 0
            ? new vscode.ThemeColor("statusBarItem.warningBackground")
            : undefined;
    } else {
      statusBar.text = "$(shield) AGH";
      statusBar.backgroundColor = undefined;
    }

    // Evaluate policy
    const workspaceRoot = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
    if (workspaceRoot) {
      policyService.loadPolicy(workspaceRoot);
      if (policyService.hasPolicy()) {
        const policyResult = policyService.evaluate(findings);
        policyTree.update(policyResult);
        if (!policyResult.passed) {
          vscode.window.showWarningMessage(
            `AGH: Policy check FAILED -- ${policyResult.violations.length} violation(s)`
          );
        }
      }
    }
  }

  // --- Commands ---

  // Scan Workspace
  context.subscriptions.push(
    vscode.commands.registerCommand("agh-ide.scanWorkspace", async () => {
      const workspaceRoot =
        vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!workspaceRoot) {
        vscode.window.showErrorMessage("AGH: No workspace folder open");
        return;
      }

      if (scanService.isScanning) {
        vscode.window.showInformationMessage("AGH: Scan already in progress");
        return;
      }

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: "AGH: Scanning workspace...",
          cancellable: false,
        },
        async (progress) => {
          progress.report({ message: "Running scanners..." });

          try {
            const { findings, summary } =
              await scanService.scanWorkspace(workspaceRoot);

            processScanResults(findings);

            const msg =
              summary.totalFindings === 0
                ? "AGH: No security issues found!"
                : `AGH: Found ${summary.totalFindings} issue(s) (${summary.bySeverity.critical}C/${summary.bySeverity.high}H/${summary.bySeverity.medium}M/${summary.bySeverity.low}L)`;

            if (summary.bySeverity.critical > 0 || summary.bySeverity.high > 0) {
              vscode.window.showWarningMessage(msg);
            } else {
              vscode.window.showInformationMessage(msg);
            }
          } catch (err) {
            vscode.window.showErrorMessage(
              `AGH: Scan failed -- ${err instanceof Error ? err.message : String(err)}`
            );
          }
        }
      );
    })
  );

  // Scan Current File
  context.subscriptions.push(
    vscode.commands.registerCommand("agh-ide.scanFile", async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showErrorMessage("AGH: No file open");
        return;
      }

      const workspaceRoot =
        vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!workspaceRoot) {
        vscode.window.showErrorMessage("AGH: No workspace folder open");
        return;
      }

      if (scanService.isScanning) {
        vscode.window.showInformationMessage("AGH: Scan already in progress");
        return;
      }

      const filePath = editor.document.uri.fsPath;

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: `AGH: Scanning ${path.basename(filePath)}...`,
          cancellable: false,
        },
        async () => {
          try {
            const { findings, summary } = await scanService.scanFile(
              workspaceRoot,
              filePath
            );

            processScanResults(findings);

            const msg =
              summary.totalFindings === 0
                ? `AGH: No issues in ${path.basename(filePath)}`
                : `AGH: Found ${summary.totalFindings} issue(s) in ${path.basename(filePath)}`;

            vscode.window.showInformationMessage(msg);
          } catch (err) {
            vscode.window.showErrorMessage(
              `AGH: Scan failed -- ${err instanceof Error ? err.message : String(err)}`
            );
          }
        }
      );
    })
  );

  // Clear Findings
  context.subscriptions.push(
    vscode.commands.registerCommand("agh-ide.clearFindings", () => {
      diagnostics.clear();
      findingsTree.clear();
      policyTree.clear();
      statusBar.text = "$(shield) AGH";
      statusBar.backgroundColor = undefined;
      vscode.window.showInformationMessage("AGH: Findings cleared");
    })
  );

  // Show Finding Detail
  context.subscriptions.push(
    vscode.commands.registerCommand(
      "agh-ide.showFindingDetail",
      async (finding: Finding) => {
        // Open the file at the finding location
        const doc = await vscode.workspace.openTextDocument(
          vscode.Uri.file(finding.filePath)
        );
        const editor = await vscode.window.showTextDocument(doc);

        const range = new vscode.Range(
          Math.max(0, finding.lineStart - 1),
          0,
          Math.max(0, finding.lineEnd - 1),
          Number.MAX_SAFE_INTEGER
        );
        editor.revealRange(range, vscode.TextEditorRevealType.InCenter);
        editor.selection = new vscode.Selection(range.start, range.end);
      }
    )
  );

  // Sync with Server
  context.subscriptions.push(
    vscode.commands.registerCommand("agh-ide.syncServer", async () => {
      if (!(await serverSync.isConfigured())) {
        const configure = await vscode.window.showWarningMessage(
          "AGH: Server not configured. Set the server URL and API token.",
          "Set Token",
          "Open Settings"
        );
        if (configure === "Set Token") {
          vscode.commands.executeCommand("agh-ide.setToken");
        } else if (configure === "Open Settings") {
          vscode.commands.executeCommand(
            "workbench.action.openSettings",
            "agh-ide.server"
          );
        }
        return;
      }

      const workspaceRoot =
        vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!workspaceRoot) return;

      const repoName = path.basename(workspaceRoot);
      const findings = diagnostics.getAllFindings();

      await vscode.window.withProgress(
        {
          location: vscode.ProgressLocation.Notification,
          title: "AGH: Syncing with server...",
          cancellable: false,
        },
        async () => {
          // Push local findings
          if (findings.length > 0) {
            const pushed = await serverSync.pushFindings(findings, repoName);
            if (pushed) {
              vscode.window.showInformationMessage(
                `AGH: Pushed ${findings.length} findings to server`
              );
            }
          }

          // Pull server findings
          const serverFindings = await serverSync.pullFindings(repoName);
          if (serverFindings.length > 0) {
            // Merge: keep local findings + add server-only findings
            const localIds = new Set(findings.map((f) => f.id));
            const newFindings = serverFindings.filter(
              (f) => !localIds.has(f.id)
            );
            if (newFindings.length > 0) {
              const merged = [...findings, ...newFindings];
              processScanResults(merged);
              vscode.window.showInformationMessage(
                `AGH: Merged ${newFindings.length} findings from server`
              );
            }
          }
        }
      );
    })
  );

  // Pull Policies
  context.subscriptions.push(
    vscode.commands.registerCommand("agh-ide.pullPolicies", async () => {
      if (!(await serverSync.isConfigured())) {
        vscode.window.showWarningMessage(
          "AGH: Server not configured. Set the server URL and API token."
        );
        return;
      }

      const workspaceRoot =
        vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!workspaceRoot) return;

      const content = await serverSync.pullPolicy();
      if (content) {
        const policyPath = path.join(workspaceRoot, "policy.yaml");
        fs.writeFileSync(policyPath, content, "utf-8");
        vscode.window.showInformationMessage(
          "AGH: Policy pulled from server and saved to policy.yaml"
        );

        // Re-evaluate if we have findings
        const findings = diagnostics.getAllFindings();
        if (findings.length > 0) {
          policyService.loadPolicy(workspaceRoot);
          if (policyService.hasPolicy()) {
            const result = policyService.evaluate(findings);
            policyTree.update(result);
          }
        }
      }
    })
  );

  // Check Policy
  context.subscriptions.push(
    vscode.commands.registerCommand("agh-ide.checkPolicy", () => {
      const workspaceRoot =
        vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!workspaceRoot) return;

      const loaded = policyService.loadPolicy(workspaceRoot);
      if (!loaded) {
        vscode.window.showInformationMessage(
          "AGH: No policy.yaml found in workspace root"
        );
        return;
      }

      const findings = diagnostics.getAllFindings();
      if (findings.length === 0) {
        vscode.window.showInformationMessage(
          "AGH: No findings to evaluate. Run a scan first."
        );
        return;
      }

      const result = policyService.evaluate(findings);
      policyTree.update(result);

      if (result.passed) {
        vscode.window.showInformationMessage("AGH: Policy check PASSED");
      } else {
        vscode.window.showWarningMessage(
          `AGH: Policy check FAILED -- ${result.violations.length} violation(s)`
        );
      }
    })
  );

  // List Scanners
  context.subscriptions.push(
    vscode.commands.registerCommand("agh-ide.listScanners", async () => {
      await scannersTree.refresh();
      vscode.commands.executeCommand("agh-ide.scanners.focus");
    })
  );

  // Set Server Token (SecretStorage)
  context.subscriptions.push(
    vscode.commands.registerCommand("agh-ide.setToken", async () => {
      const token = await vscode.window.showInputBox({
        prompt: "Enter your AuditGitHub server API token",
        password: true,
        ignoreFocusOut: true,
      });
      if (token) {
        await tokenManager.setToken(token);
        vscode.window.showInformationMessage(
          "AGH: API token saved securely"
        );
      }
    })
  );

  // Delete Server Token
  context.subscriptions.push(
    vscode.commands.registerCommand("agh-ide.deleteToken", async () => {
      await tokenManager.deleteToken();
      vscode.window.showInformationMessage("AGH: API token removed");
    })
  );

  // --- Scan on Save ---
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument(async (doc) => {
      const currentSettings = getSettings();
      if (!currentSettings.scanOnSave) return;

      const workspaceRoot =
        vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
      if (!workspaceRoot) return;

      if (scanService.isScanning) return;

      try {
        const { findings } = await scanService.scanFile(
          workspaceRoot,
          doc.uri.fsPath
        );
        processScanResults(findings);
      } catch {
        // Silently fail on save -- don't disrupt the user
      }
    })
  );

  // --- Re-register custom scanners when settings change ---
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration("agh-ide.scanners.custom")) {
        // Remove existing custom scanners
        for (const id of registry.ids()) {
          if (id.startsWith("custom-")) {
            registry.unregister(id);
          }
        }
        // Re-register from updated settings
        const updated = getSettings();
        for (const def of updated.scanners.custom) {
          registry.register(new CustomScanner(def));
        }
        scannersTree.refresh();
      }
    })
  );

  // --- Cleanup ---
  context.subscriptions.push(diagnostics);
  context.subscriptions.push(outputChannel);

  outputChannel.appendLine(
    `AGH IDE activated with ${registry.size} scanner(s)`
  );
}

export function deactivate() {
  outputChannel?.appendLine("AGH IDE deactivated");
}
