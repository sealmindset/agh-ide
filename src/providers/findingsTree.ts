import * as vscode from "vscode";
import * as path from "path";
import {
  Finding,
  Severity,
  ScanCategory,
  ScanSummary,
  SEVERITY_ORDER,
} from "../models/finding";

type TreeElement = SeverityNode | CategoryNode | FileNode | FindingNode;

class SeverityNode {
  constructor(
    public readonly severity: Severity,
    public readonly count: number
  ) {}
}

class CategoryNode {
  constructor(
    public readonly severity: Severity,
    public readonly category: ScanCategory,
    public readonly count: number
  ) {}
}

class FileNode {
  constructor(
    public readonly severity: Severity,
    public readonly category: ScanCategory,
    public readonly filePath: string,
    public readonly findings: Finding[]
  ) {}
}

class FindingNode {
  constructor(public readonly finding: Finding) {}
}

export class FindingsTreeProvider
  implements vscode.TreeDataProvider<TreeElement>
{
  private findings: Finding[] = [];
  private _onDidChangeTreeData = new vscode.EventEmitter<
    TreeElement | undefined
  >();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  update(findings: Finding[]): void {
    this.findings = findings.sort(
      (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
    );
    this._onDidChangeTreeData.fire(undefined);
  }

  clear(): void {
    this.findings = [];
    this._onDidChangeTreeData.fire(undefined);
  }

  getSummary(): ScanSummary | undefined {
    if (this.findings.length === 0) return undefined;

    const bySeverity: Record<Severity, number> = {
      critical: 0,
      high: 0,
      medium: 0,
      low: 0,
      info: 0,
    };
    const byCategory: Record<ScanCategory, number> = {
      secrets: 0,
      sast: 0,
      sca: 0,
      iac: 0,
    };
    const byScanner: Record<string, number> = {};

    for (const f of this.findings) {
      bySeverity[f.severity]++;
      byCategory[f.category]++;
      byScanner[f.scanner] = (byScanner[f.scanner] ?? 0) + 1;
    }

    return {
      totalFindings: this.findings.length,
      bySeverity,
      byCategory,
      byScanner,
      duration: 0,
      scannersRun: [...new Set(this.findings.map((f) => f.scanner))],
      scannersSkipped: [],
      scannersErrored: [],
    };
  }

  getTreeItem(element: TreeElement): vscode.TreeItem {
    if (element instanceof SeverityNode) {
      const item = new vscode.TreeItem(
        `${severityIcon(element.severity)} ${element.severity.toUpperCase()} (${element.count})`,
        vscode.TreeItemCollapsibleState.Expanded
      );
      item.contextValue = "severity";
      return item;
    }

    if (element instanceof CategoryNode) {
      const item = new vscode.TreeItem(
        `${categoryIcon(element.category)} ${categoryLabel(element.category)} (${element.count})`,
        vscode.TreeItemCollapsibleState.Collapsed
      );
      item.contextValue = "category";
      return item;
    }

    if (element instanceof FileNode) {
      const item = new vscode.TreeItem(
        `${path.basename(element.filePath)} (${element.findings.length})`,
        vscode.TreeItemCollapsibleState.Collapsed
      );
      item.description = path.dirname(element.filePath);
      item.resourceUri = vscode.Uri.file(element.filePath);
      item.contextValue = "file";
      return item;
    }

    if (element instanceof FindingNode) {
      const f = element.finding;
      const item = new vscode.TreeItem(
        `L${f.lineStart}: ${f.title}`,
        vscode.TreeItemCollapsibleState.None
      );
      item.description = f.ruleId ?? f.cveId;
      item.tooltip = new vscode.MarkdownString(
        `**${f.title}**\n\n${f.description}\n\n` +
          (f.remediation ? `**Fix:** ${f.remediation}` : "")
      );
      item.command = {
        command: "agh-ide.showFindingDetail",
        title: "Show Finding",
        arguments: [f],
      };
      item.iconPath = new vscode.ThemeIcon(
        f.severity === "critical" || f.severity === "high"
          ? "error"
          : f.severity === "medium"
            ? "warning"
            : "info"
      );
      item.contextValue = "finding";
      return item;
    }

    return new vscode.TreeItem("Unknown");
  }

  getChildren(element?: TreeElement): TreeElement[] {
    if (!element) {
      // Root: group by severity
      const grouped = new Map<Severity, Finding[]>();
      for (const f of this.findings) {
        const list = grouped.get(f.severity) ?? [];
        list.push(f);
        grouped.set(f.severity, list);
      }

      const severities: Severity[] = [
        "critical",
        "high",
        "medium",
        "low",
        "info",
      ];
      return severities
        .filter((s) => grouped.has(s))
        .map((s) => new SeverityNode(s, grouped.get(s)!.length));
    }

    if (element instanceof SeverityNode) {
      // Severity -> categories
      const sevFindings = this.findings.filter(
        (f) => f.severity === element.severity
      );
      const grouped = new Map<ScanCategory, Finding[]>();
      for (const f of sevFindings) {
        const list = grouped.get(f.category) ?? [];
        list.push(f);
        grouped.set(f.category, list);
      }
      return Array.from(grouped.entries()).map(
        ([cat, findings]) =>
          new CategoryNode(element.severity, cat, findings.length)
      );
    }

    if (element instanceof CategoryNode) {
      // Category -> files
      const catFindings = this.findings.filter(
        (f) =>
          f.severity === element.severity && f.category === element.category
      );
      const grouped = new Map<string, Finding[]>();
      for (const f of catFindings) {
        const list = grouped.get(f.filePath) ?? [];
        list.push(f);
        grouped.set(f.filePath, list);
      }
      return Array.from(grouped.entries()).map(
        ([filePath, findings]) =>
          new FileNode(element.severity, element.category, filePath, findings)
      );
    }

    if (element instanceof FileNode) {
      // File -> individual findings
      return element.findings.map((f) => new FindingNode(f));
    }

    return [];
  }
}

function severityIcon(severity: Severity): string {
  switch (severity) {
    case "critical":
      return "$(error)";
    case "high":
      return "$(error)";
    case "medium":
      return "$(warning)";
    case "low":
      return "$(info)";
    case "info":
      return "$(note)";
  }
}

function categoryIcon(category: ScanCategory): string {
  switch (category) {
    case "secrets":
      return "$(key)";
    case "sast":
      return "$(code)";
    case "sca":
      return "$(package)";
    case "iac":
      return "$(server)";
  }
}

function categoryLabel(category: ScanCategory): string {
  switch (category) {
    case "secrets":
      return "Secrets";
    case "sast":
      return "Code Vulnerabilities";
    case "sca":
      return "Dependencies";
    case "iac":
      return "Infrastructure";
  }
}
