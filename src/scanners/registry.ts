import * as vscode from "vscode";
import { Scanner } from "./base";
import { ScanCategory } from "../models/finding";

export class ScannerRegistry {
  private scanners: Map<string, Scanner> = new Map();
  private outputChannel: vscode.OutputChannel;

  constructor(outputChannel: vscode.OutputChannel) {
    this.outputChannel = outputChannel;
  }

  register(scanner: Scanner): void {
    if (this.scanners.has(scanner.id)) {
      this.outputChannel.appendLine(
        `[Registry] Scanner "${scanner.id}" already registered, replacing.`
      );
    }
    this.scanners.set(scanner.id, scanner);
    this.outputChannel.appendLine(
      `[Registry] Registered scanner: ${scanner.name} (${scanner.id})`
    );
  }

  unregister(id: string): boolean {
    const removed = this.scanners.delete(id);
    if (removed) {
      this.outputChannel.appendLine(
        `[Registry] Unregistered scanner: ${id}`
      );
    }
    return removed;
  }

  get(id: string): Scanner | undefined {
    return this.scanners.get(id);
  }

  getAll(): Scanner[] {
    return Array.from(this.scanners.values());
  }

  getByCategory(category: ScanCategory): Scanner[] {
    return this.getAll().filter((s) => s.categories.includes(category));
  }

  async getAvailable(): Promise<Scanner[]> {
    const results = await Promise.all(
      this.getAll().map(async (s) => ({
        scanner: s,
        available: await s.isAvailable(),
      }))
    );
    return results.filter((r) => r.available).map((r) => r.scanner);
  }

  get size(): number {
    return this.scanners.size;
  }

  ids(): string[] {
    return Array.from(this.scanners.keys());
  }
}
