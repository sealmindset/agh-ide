import * as path from "path";
import { BaseScanner, ScanOptions } from "./base";
import { Finding, ScanCategory, ScanResult, Severity } from "../models/finding";
import { commandExists, exec } from "../utils/process";
import { CustomScannerDef } from "../config/settings";

/**
 * CustomScanner wraps any CLI tool that outputs SARIF or JSON,
 * allowing users to add new scanners via extension settings.
 */
export class CustomScanner extends BaseScanner {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly categories: ScanCategory[];
  readonly binary: string;
  private args: string[];
  private parser: "sarif" | "json" | "csv" | "regex";

  constructor(def: CustomScannerDef) {
    super();
    this.id = `custom-${def.id}`;
    this.name = def.name;
    this.description = `Custom scanner: ${def.name}`;
    this.categories = (def.categories ?? ["sast"]) as ScanCategory[];
    this.binary = def.command;
    this.args = def.args ?? [];
    this.parser = def.parser ?? "json";
  }

  async isAvailable(): Promise<boolean> {
    return commandExists(this.binary);
  }

  async scan(options: ScanOptions): Promise<ScanResult> {
    const start = Date.now();

    const args = this.args.map((a) =>
      a
        .replace("${workspaceFolder}", options.cwd)
        .replace("${file}", options.filePath ?? options.cwd)
    );

    const result = await exec(this.binary, args, {
      cwd: options.cwd,
      timeout: options.timeout ?? 300_000,
    });

    let findings: Finding[] = [];

    if (result.stdout.trim().length > 0) {
      try {
        switch (this.parser) {
          case "sarif":
            findings = this.parseSarif(result.stdout, options.cwd);
            break;
          case "json":
            findings = this.parseJson(result.stdout, options.cwd);
            break;
          default:
            findings = [];
        }
      } catch {
        return {
          scanner: this.id,
          category: this.categories[0],
          findings: [],
          duration: this.elapsed(start),
          error: `Failed to parse ${this.parser} output from ${this.name}`,
        };
      }
    }

    return {
      scanner: this.id,
      category: this.categories[0],
      findings,
      duration: this.elapsed(start),
      error: result.exitCode > 1 ? result.stderr : undefined,
    };
  }

  private parseSarif(stdout: string, cwd: string): Finding[] {
    const sarif = JSON.parse(stdout);
    const findings: Finding[] = [];

    for (const run of sarif.runs ?? []) {
      for (const res of run.results ?? []) {
        const loc = res.locations?.[0]?.physicalLocation;
        if (!loc) continue;

        const filePath = path.isAbsolute(loc.artifactLocation.uri)
          ? loc.artifactLocation.uri
          : path.join(cwd, loc.artifactLocation.uri.replace(/^file:\/\//, ""));

        findings.push(
          this.makeFinding({
            title: res.message?.text ?? res.ruleId ?? "Finding",
            description: res.message?.text ?? "",
            severity: mapLevel(res.level),
            filePath,
            lineStart: loc.region?.startLine ?? 1,
            lineEnd: loc.region?.endLine ?? loc.region?.startLine ?? 1,
            ruleId: res.ruleId,
          })
        );
      }
    }

    return findings;
  }

  private parseJson(stdout: string, cwd: string): Finding[] {
    const data = JSON.parse(stdout);
    const items = Array.isArray(data) ? data : data.results ?? data.findings ?? [];
    const findings: Finding[] = [];

    for (const item of items) {
      findings.push(
        this.makeFinding({
          title: item.title ?? item.message ?? item.rule_id ?? "Finding",
          description: item.description ?? item.message ?? "",
          severity: (item.severity?.toLowerCase() as Severity) ?? "medium",
          filePath: item.file
            ? path.isAbsolute(item.file)
              ? item.file
              : path.join(cwd, item.file)
            : cwd,
          lineStart: item.line ?? item.start_line ?? 1,
          lineEnd: item.end_line ?? item.line ?? 1,
          ruleId: item.rule_id ?? item.ruleId,
          cveId: item.cve_id ?? item.cveId,
        })
      );
    }

    return findings;
  }
}

function mapLevel(level?: string): Severity {
  switch (level) {
    case "error":
      return "high";
    case "warning":
      return "medium";
    case "note":
      return "low";
    default:
      return "medium";
  }
}
