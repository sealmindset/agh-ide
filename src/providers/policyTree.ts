import * as vscode from "vscode";
import { PolicyResult, PolicyViolation } from "../models/finding";

type PolicyTreeElement = StatusNode | ViolationNode;

class StatusNode {
  constructor(
    public readonly passed: boolean,
    public readonly violationCount: number
  ) {}
}

class ViolationNode {
  constructor(public readonly violation: PolicyViolation) {}
}

export class PolicyTreeProvider
  implements vscode.TreeDataProvider<PolicyTreeElement>
{
  private result: PolicyResult | undefined;
  private _onDidChangeTreeData =
    new vscode.EventEmitter<PolicyTreeElement | undefined>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  update(result: PolicyResult): void {
    this.result = result;
    this._onDidChangeTreeData.fire(undefined);
  }

  clear(): void {
    this.result = undefined;
    this._onDidChangeTreeData.fire(undefined);
  }

  getTreeItem(element: PolicyTreeElement): vscode.TreeItem {
    if (element instanceof StatusNode) {
      const item = new vscode.TreeItem(
        element.passed
          ? "Policy: PASSED"
          : `Policy: FAILED (${element.violationCount} violations)`,
        element.violationCount > 0
          ? vscode.TreeItemCollapsibleState.Expanded
          : vscode.TreeItemCollapsibleState.None
      );
      item.iconPath = new vscode.ThemeIcon(
        element.passed ? "check" : "error",
        element.passed
          ? new vscode.ThemeColor("testing.iconPassed")
          : new vscode.ThemeColor("testing.iconFailed")
      );
      return item;
    }

    if (element instanceof ViolationNode) {
      const v = element.violation;
      const item = new vscode.TreeItem(
        v.message,
        vscode.TreeItemCollapsibleState.None
      );
      item.description = `${v.count}/${v.threshold}`;
      item.tooltip = `Rule: ${v.rule}\nSeverity: ${v.severity}\nFound: ${v.count}, Max: ${v.threshold}`;
      item.iconPath = new vscode.ThemeIcon("warning");
      return item;
    }

    return new vscode.TreeItem("Unknown");
  }

  getChildren(element?: PolicyTreeElement): PolicyTreeElement[] {
    if (!this.result) return [];

    if (!element) {
      return [new StatusNode(this.result.passed, this.result.violations.length)];
    }

    if (element instanceof StatusNode) {
      return (this.result.violations ?? []).map(
        (v) => new ViolationNode(v)
      );
    }

    return [];
  }
}
