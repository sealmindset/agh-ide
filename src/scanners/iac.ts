import * as path from "path";
import { BaseScanner, ScanOptions } from "./base";
import { Finding, ScanCategory, ScanResult, Severity } from "../models/finding";
import { commandExists, exec } from "../utils/process";
import { getSettings } from "../config/settings";

interface CheckovResult {
  results?: {
    passed_checks?: CheckovCheck[];
    failed_checks?: CheckovCheck[];
  };
}

interface CheckovCheck {
  check_id: string;
  check_type: string;
  check_result: { result: string };
  bc_check_id?: string;
  check_class?: string;
  code_block?: Array<[number, string]>;
  description?: string;
  file_abs_path: string;
  file_line_range: [number, number];
  file_path: string;
  guideline?: string;
  resource: string;
  severity?: string;
}

export class IacScanner extends BaseScanner {
  readonly id = "checkov";
  readonly name = "Checkov";
  readonly description = "Infrastructure-as-code scanning (Terraform, Docker, K8s)";
  readonly categories: ScanCategory[] = ["iac"];
  readonly binary: string;

  constructor() {
    super();
    this.binary = getSettings().scanners.paths.checkov;
  }

  async isAvailable(): Promise<boolean> {
    return commandExists(this.binary);
  }

  async scan(options: ScanOptions): Promise<ScanResult> {
    const start = Date.now();
    const findings: Finding[] = [];

    const args = [
      "--directory",
      options.filePath ?? options.cwd,
      "--output",
      "json",
      "--quiet",
      "--compact",
    ];

    const result = await exec(this.binary, args, {
      cwd: options.cwd,
      timeout: options.timeout ?? 300_000,
    });

    if (result.stdout.trim().length > 0) {
      try {
        const raw = JSON.parse(result.stdout);
        // Checkov returns an array when multiple frameworks are scanned
        const results: CheckovResult[] = Array.isArray(raw) ? raw : [raw];

        for (const checkovResult of results) {
          for (const check of checkovResult.results?.failed_checks ?? []) {
            const filePath = check.file_abs_path
              ? check.file_abs_path
              : path.join(options.cwd, check.file_path);

            findings.push(
              this.makeFinding({
                title: `${check.check_id}: ${check.resource}`,
                description: check.description ?? check.check_id,
                severity: mapCheckovSeverity(check.severity),
                filePath,
                lineStart: check.file_line_range[0],
                lineEnd: check.file_line_range[1],
                ruleId: check.check_id,
                remediation: check.guideline,
                confidence: "high",
                codeSnippet: check.code_block
                  ?.map(([, line]) => line)
                  .join("\n"),
                metadata: {
                  checkType: check.check_type,
                  resource: check.resource,
                  bcCheckId: check.bc_check_id,
                },
              })
            );
          }
        }
      } catch {
        return {
          scanner: this.id,
          category: "iac",
          findings: [],
          duration: this.elapsed(start),
          error: `Failed to parse checkov output: ${result.stderr}`,
        };
      }
    }

    return {
      scanner: this.id,
      category: "iac",
      findings,
      duration: this.elapsed(start),
      error: result.exitCode > 1 ? result.stderr : undefined,
    };
  }
}

function mapCheckovSeverity(severity?: string): Severity {
  switch (severity?.toUpperCase()) {
    case "CRITICAL":
      return "critical";
    case "HIGH":
      return "high";
    case "MEDIUM":
      return "medium";
    case "LOW":
      return "low";
    default:
      return "medium"; // Checkov defaults to medium when no severity
  }
}
