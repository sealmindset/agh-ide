import * as vscode from "vscode";
import { ScannerRegistry } from "../scanners/registry";
import { Scanner } from "../scanners/base";

type ScannerTreeElement = ScannerNode;

class ScannerNode {
  constructor(
    public readonly scanner: Scanner,
    public readonly available: boolean
  ) {}
}

export class ScannersTreeProvider
  implements vscode.TreeDataProvider<ScannerTreeElement>
{
  private registry: ScannerRegistry;
  private availability: Map<string, boolean> = new Map();
  private _onDidChangeTreeData =
    new vscode.EventEmitter<ScannerTreeElement | undefined>();
  readonly onDidChangeTreeData = this._onDidChangeTreeData.event;

  constructor(registry: ScannerRegistry) {
    this.registry = registry;
  }

  async refresh(): Promise<void> {
    this.availability.clear();
    const scanners = this.registry.getAll();
    await Promise.all(
      scanners.map(async (s) => {
        const avail = await s.isAvailable();
        this.availability.set(s.id, avail);
      })
    );
    this._onDidChangeTreeData.fire(undefined);
  }

  getTreeItem(element: ScannerTreeElement): vscode.TreeItem {
    const s = element.scanner;
    const avail = element.available;

    const item = new vscode.TreeItem(
      s.name,
      vscode.TreeItemCollapsibleState.None
    );

    item.description = avail ? "Ready" : "Not installed";
    item.tooltip = new vscode.MarkdownString(
      `**${s.name}** (${s.id})\n\n${s.description}\n\n` +
        `Categories: ${s.categories.join(", ")}\n\n` +
        `Binary: \`${s.binary}\`\n\n` +
        `Status: ${avail ? "Available" : "Not found -- install `" + s.binary + "` to enable"}`
    );
    item.iconPath = new vscode.ThemeIcon(
      avail ? "check" : "close",
      avail
        ? new vscode.ThemeColor("testing.iconPassed")
        : new vscode.ThemeColor("testing.iconFailed")
    );
    item.contextValue = avail ? "scanner-available" : "scanner-unavailable";

    return item;
  }

  getChildren(): ScannerTreeElement[] {
    return this.registry.getAll().map(
      (s) => new ScannerNode(s, this.availability.get(s.id) ?? false)
    );
  }
}
