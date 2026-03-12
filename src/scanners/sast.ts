import * as path from "path";
import { BaseScanner, ScanOptions } from "./base";
import { Finding, ScanCategory, ScanResult, Severity } from "../models/finding";
import { commandExists, exec } from "../utils/process";
import { getSettings } from "../config/settings";

interface SarifRun {
  tool: { driver: { name: string; rules?: SarifRule[] } };
  results: SarifResult[];
}

interface SarifRule {
  id: string;
  shortDescription?: { text: string };
  defaultConfiguration?: { level: string };
  properties?: { "security-severity"?: string; cwe?: string[] };
}

interface SarifResult {
  ruleId: string;
  message: { text: string };
  level?: string;
  locations?: Array<{
    physicalLocation: {
      artifactLocation: { uri: string };
      region?: { startLine: number; endLine?: number; startColumn?: number };
    };
  }>;
  fixes?: Array<{
    description: { text: string };
  }>;
}

export class SastScanner extends BaseScanner {
  readonly id = "semgrep";
  readonly name = "Semgrep";
  readonly description = "Static analysis for code vulnerabilities (SAST)";
  readonly categories: ScanCategory[] = ["sast"];
  readonly binary: string;

  constructor() {
    super();
    this.binary = getSettings().scanners.paths.semgrep;
  }

  async isAvailable(): Promise<boolean> {
    return commandExists(this.binary);
  }

  async scan(options: ScanOptions): Promise<ScanResult> {
    const start = Date.now();
    const findings: Finding[] = [];

    const args = [
      "scan",
      "--config",
      "auto",
      "--sarif",
      "--quiet",
    ];

    if (options.filePath) {
      args.push(options.filePath);
    } else {
      args.push(options.cwd);
    }

    const result = await exec(this.binary, args, {
      cwd: options.cwd,
      timeout: options.timeout ?? 600_000,
      env: { SEMGREP_SEND_METRICS: "off" },
    });

    if (result.stdout.trim().length > 0) {
      try {
        const sarif = JSON.parse(result.stdout);
        const runs: SarifRun[] = sarif.runs ?? [];

        for (const run of runs) {
          const rulesMap = new Map<string, SarifRule>();
          for (const rule of run.tool.driver.rules ?? []) {
            rulesMap.set(rule.id, rule);
          }

          for (const res of run.results) {
            const rule = rulesMap.get(res.ruleId);
            const location = res.locations?.[0]?.physicalLocation;
            if (!location) continue;

            const filePath = path.isAbsolute(location.artifactLocation.uri)
              ? location.artifactLocation.uri
              : path.join(options.cwd, location.artifactLocation.uri.replace(/^file:\/\//, ""));

            const severity = mapSarifSeverity(
              res.level,
              rule?.properties?.["security-severity"]
            );

            const cweIds = rule?.properties?.cwe;

            findings.push(
              this.makeFinding({
                title: rule?.shortDescription?.text ?? res.ruleId,
                description: res.message.text,
                severity,
                filePath,
                lineStart: location.region?.startLine ?? 1,
                lineEnd: location.region?.endLine ?? location.region?.startLine ?? 1,
                column: location.region?.startColumn,
                ruleId: res.ruleId,
                cweId: cweIds?.[0],
                remediation: res.fixes?.[0]?.description.text,
                confidence: severity === "critical" || severity === "high" ? "high" : "medium",
              })
            );
          }
        }
      } catch {
        return {
          scanner: this.id,
          category: "sast",
          findings: [],
          duration: this.elapsed(start),
          error: `Failed to parse semgrep SARIF output: ${result.stderr}`,
        };
      }
    }

    return {
      scanner: this.id,
      category: "sast",
      findings,
      duration: this.elapsed(start),
      error: result.exitCode > 1 ? result.stderr : undefined,
    };
  }
}

function mapSarifSeverity(level?: string, securitySeverity?: string): Severity {
  if (securitySeverity) {
    const score = parseFloat(securitySeverity);
    if (score >= 9.0) return "critical";
    if (score >= 7.0) return "high";
    if (score >= 4.0) return "medium";
    if (score >= 1.0) return "low";
    return "info";
  }

  switch (level) {
    case "error":
      return "high";
    case "warning":
      return "medium";
    case "note":
      return "low";
    default:
      return "info";
  }
}
