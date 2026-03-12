import * as path from "path";
import { BaseScanner, ScanOptions } from "./base";
import { Finding, ScanCategory, ScanResult, Severity } from "../models/finding";
import { commandExists, exec } from "../utils/process";
import { getSettings } from "../config/settings";

interface GitleaksResult {
  RuleID: string;
  Description: string;
  StartLine: number;
  EndLine: number;
  StartColumn: number;
  EndColumn: number;
  Match: string;
  Secret: string;
  File: string;
  Entropy: number;
  Author: string;
  Email: string;
  Date: string;
  Message: string;
  Tags: string[];
  Fingerprint: string;
}

export class SecretsScanner extends BaseScanner {
  readonly id = "gitleaks";
  readonly name = "Gitleaks";
  readonly description = "Detect secrets, API keys, and tokens in source code";
  readonly categories: ScanCategory[] = ["secrets"];
  readonly binary: string;

  constructor() {
    super();
    this.binary = getSettings().scanners.paths.gitleaks;
  }

  async isAvailable(): Promise<boolean> {
    return commandExists(this.binary);
  }

  async scan(options: ScanOptions): Promise<ScanResult> {
    const start = Date.now();
    const findings: Finding[] = [];

    const args = [
      "detect",
      "--source",
      options.filePath ?? options.cwd,
      "--report-format",
      "json",
      "--report-path",
      "/dev/stdout",
      "--no-git",
      "--exit-code",
      "0",
    ];

    const result = await exec(this.binary, args, {
      cwd: options.cwd,
      timeout: options.timeout ?? 300_000,
    });

    if (result.stdout.trim().length > 0) {
      try {
        const parsed: GitleaksResult[] = JSON.parse(result.stdout);
        for (const item of parsed) {
          const filePath = path.isAbsolute(item.File)
            ? item.File
            : path.join(options.cwd, item.File);

          findings.push(
            this.makeFinding({
              title: `Secret detected: ${item.Description}`,
              description: `Rule: ${item.RuleID}\nMatch: ${maskSecret(item.Match)}`,
              severity: "critical",
              filePath,
              lineStart: item.StartLine,
              lineEnd: item.EndLine,
              column: item.StartColumn,
              ruleId: item.RuleID,
              confidence: "high",
              metadata: {
                fingerprint: item.Fingerprint,
                entropy: item.Entropy,
                author: item.Author,
                tags: item.Tags,
              },
            })
          );
        }
      } catch {
        return {
          scanner: this.id,
          category: "secrets",
          findings: [],
          duration: this.elapsed(start),
          error: `Failed to parse gitleaks output: ${result.stderr}`,
        };
      }
    }

    return {
      scanner: this.id,
      category: "secrets",
      findings,
      duration: this.elapsed(start),
      error: result.exitCode > 1 ? result.stderr : undefined,
    };
  }
}

function maskSecret(value: string): string {
  if (value.length <= 8) {
    return "****";
  }
  return value.slice(0, 4) + "****" + value.slice(-4);
}
