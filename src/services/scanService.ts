import * as vscode from "vscode";
import { ScannerRegistry } from "../scanners/registry";
import { ScanOptions } from "../scanners/base";
import {
  Finding,
  ScanResult,
  ScanSummary,
  Severity,
  ScanCategory,
  severityAtOrAbove,
} from "../models/finding";
import { getSettings } from "../config/settings";

export class ScanService {
  private registry: ScannerRegistry;
  private outputChannel: vscode.OutputChannel;
  private scanning = false;

  constructor(
    registry: ScannerRegistry,
    outputChannel: vscode.OutputChannel
  ) {
    this.registry = registry;
    this.outputChannel = outputChannel;
  }

  get isScanning(): boolean {
    return this.scanning;
  }

  async scanWorkspace(cwd: string): Promise<{
    findings: Finding[];
    summary: ScanSummary;
  }> {
    return this.runScan({ cwd });
  }

  async scanFile(cwd: string, filePath: string): Promise<{
    findings: Finding[];
    summary: ScanSummary;
  }> {
    return this.runScan({ cwd, filePath });
  }

  private async runScan(options: ScanOptions): Promise<{
    findings: Finding[];
    summary: ScanSummary;
  }> {
    if (this.scanning) {
      throw new Error("A scan is already in progress");
    }

    this.scanning = true;
    const start = Date.now();
    const settings = getSettings();
    const severityFilter = settings.severityFilter as Severity;

    const allFindings: Finding[] = [];
    const scannersRun: string[] = [];
    const scannersSkipped: string[] = [];
    const scannersErrored: string[] = [];

    try {
      const available = await this.registry.getAvailable();
      const allScanners = this.registry.getAll();

      // Determine which scanners to skip (disabled or unavailable)
      for (const scanner of allScanners) {
        const isEnabled = this.isScannerEnabled(scanner.id);
        const isAvailable = available.some((s) => s.id === scanner.id);

        if (!isEnabled) {
          scannersSkipped.push(scanner.id);
          this.outputChannel.appendLine(
            `[Scan] Skipping ${scanner.name} (disabled in settings)`
          );
          continue;
        }

        if (!isAvailable) {
          scannersSkipped.push(scanner.id);
          this.outputChannel.appendLine(
            `[Scan] Skipping ${scanner.name} (binary not found: ${scanner.binary})`
          );
          continue;
        }
      }

      // Run enabled + available scanners in parallel
      const runnableScanners = available.filter((s) =>
        this.isScannerEnabled(s.id)
      );

      this.outputChannel.appendLine(
        `[Scan] Running ${runnableScanners.length} scanner(s): ${runnableScanners.map((s) => s.name).join(", ")}`
      );

      const results = await Promise.allSettled(
        runnableScanners.map(async (scanner) => {
          this.outputChannel.appendLine(
            `[Scan] Starting ${scanner.name}...`
          );
          const result = await scanner.scan(options);
          this.outputChannel.appendLine(
            `[Scan] ${scanner.name} finished: ${result.findings.length} findings in ${result.duration}ms`
          );
          return result;
        })
      );

      for (let i = 0; i < results.length; i++) {
        const scanner = runnableScanners[i];
        const result = results[i];

        if (result.status === "fulfilled") {
          const scanResult: ScanResult = result.value;
          scannersRun.push(scanner.id);

          if (scanResult.error) {
            this.outputChannel.appendLine(
              `[Scan] ${scanner.name} warning: ${scanResult.error}`
            );
            scannersErrored.push(scanner.id);
          }

          // Filter by severity
          const filtered = scanResult.findings.filter((f) =>
            severityAtOrAbove(f.severity, severityFilter)
          );
          allFindings.push(...filtered);
        } else {
          scannersErrored.push(scanner.id);
          this.outputChannel.appendLine(
            `[Scan] ${scanner.name} failed: ${result.reason}`
          );
        }
      }

      const summary = this.buildSummary(
        allFindings,
        Date.now() - start,
        scannersRun,
        scannersSkipped,
        scannersErrored
      );

      this.outputChannel.appendLine(
        `[Scan] Complete: ${summary.totalFindings} findings (${summary.bySeverity.critical}C/${summary.bySeverity.high}H/${summary.bySeverity.medium}M/${summary.bySeverity.low}L) in ${summary.duration}ms`
      );

      return { findings: allFindings, summary };
    } finally {
      this.scanning = false;
    }
  }

  private isScannerEnabled(scannerId: string): boolean {
    const settings = getSettings();
    switch (scannerId) {
      case "gitleaks":
        return settings.scanners.secrets.enabled;
      case "semgrep":
        return settings.scanners.sast.enabled;
      case "trivy":
        return settings.scanners.deps.enabled;
      case "checkov":
        return settings.scanners.iac.enabled;
      default:
        return true; // custom scanners are always enabled if registered
    }
  }

  private buildSummary(
    findings: Finding[],
    duration: number,
    scannersRun: string[],
    scannersSkipped: string[],
    scannersErrored: string[]
  ): ScanSummary {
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

    for (const f of findings) {
      bySeverity[f.severity]++;
      byCategory[f.category]++;
      byScanner[f.scanner] = (byScanner[f.scanner] ?? 0) + 1;
    }

    return {
      totalFindings: findings.length,
      bySeverity,
      byCategory,
      byScanner,
      duration,
      scannersRun,
      scannersSkipped,
      scannersErrored,
    };
  }
}
