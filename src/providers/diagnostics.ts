import * as vscode from "vscode";
import { Finding, Severity, SEVERITY_ORDER } from "../models/finding";

const SEVERITY_TO_DIAGNOSTIC: Record<Severity, vscode.DiagnosticSeverity> = {
  critical: vscode.DiagnosticSeverity.Error,
  high: vscode.DiagnosticSeverity.Error,
  medium: vscode.DiagnosticSeverity.Warning,
  low: vscode.DiagnosticSeverity.Information,
  info: vscode.DiagnosticSeverity.Hint,
};

export class DiagnosticsProvider {
  private diagnosticCollection: vscode.DiagnosticCollection;
  private findingsByFile: Map<string, Finding[]> = new Map();

  constructor() {
    this.diagnosticCollection =
      vscode.languages.createDiagnosticCollection("agh-ide");
  }

  update(findings: Finding[]): void {
    this.diagnosticCollection.clear();
    this.findingsByFile.clear();

    // Group findings by file
    for (const finding of findings) {
      const existing = this.findingsByFile.get(finding.filePath) ?? [];
      existing.push(finding);
      this.findingsByFile.set(finding.filePath, existing);
    }

    // Create diagnostics per file
    for (const [filePath, fileFindings] of this.findingsByFile) {
      const uri = vscode.Uri.file(filePath);
      const diagnostics = fileFindings.map((f) => this.toDiagnostic(f));
      this.diagnosticCollection.set(uri, diagnostics);
    }
  }

  clear(): void {
    this.diagnosticCollection.clear();
    this.findingsByFile.clear();
  }

  getFindings(filePath: string): Finding[] {
    return this.findingsByFile.get(filePath) ?? [];
  }

  getAllFindings(): Finding[] {
    const all: Finding[] = [];
    for (const findings of this.findingsByFile.values()) {
      all.push(...findings);
    }
    return all.sort(
      (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
    );
  }

  dispose(): void {
    this.diagnosticCollection.dispose();
  }

  private toDiagnostic(finding: Finding): vscode.Diagnostic {
    const range = new vscode.Range(
      Math.max(0, finding.lineStart - 1),
      finding.column ? Math.max(0, finding.column - 1) : 0,
      Math.max(0, finding.lineEnd - 1),
      Number.MAX_SAFE_INTEGER
    );

    const diagnostic = new vscode.Diagnostic(
      range,
      finding.title,
      SEVERITY_TO_DIAGNOSTIC[finding.severity]
    );

    diagnostic.source = `AGH (${finding.scanner})`;
    diagnostic.code = finding.ruleId ?? finding.cveId;

    if (finding.remediation) {
      diagnostic.message += `\n\nRemediation: ${finding.remediation}`;
    }

    if (finding.cveId) {
      diagnostic.message += `\n\nCVE: ${finding.cveId}`;
    }

    if (finding.packageName) {
      diagnostic.message += `\nPackage: ${finding.packageName}@${finding.packageVersion}`;
      if (finding.fixedVersion) {
        diagnostic.message += ` → ${finding.fixedVersion}`;
      }
    }

    return diagnostic;
  }
}
