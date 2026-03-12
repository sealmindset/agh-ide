import * as path from "path";
import { BaseScanner, ScanOptions } from "./base";
import { Finding, ScanCategory, ScanResult, Severity } from "../models/finding";
import { commandExists, exec } from "../utils/process";
import { getSettings } from "../config/settings";

interface TrivyResult {
  Results?: TrivyTarget[];
}

interface TrivyTarget {
  Target: string;
  Type: string;
  Vulnerabilities?: TrivyVuln[];
}

interface TrivyVuln {
  VulnerabilityID: string;
  PkgName: string;
  InstalledVersion: string;
  FixedVersion?: string;
  Title?: string;
  Description?: string;
  Severity: string;
  PrimaryURL?: string;
  CweIDs?: string[];
}

export class DepsScanner extends BaseScanner {
  readonly id = "trivy";
  readonly name = "Trivy";
  readonly description = "Dependency vulnerability scanning (SCA)";
  readonly categories: ScanCategory[] = ["sca"];
  readonly binary: string;

  constructor() {
    super();
    this.binary = getSettings().scanners.paths.trivy;
  }

  async isAvailable(): Promise<boolean> {
    return commandExists(this.binary);
  }

  async scan(options: ScanOptions): Promise<ScanResult> {
    const start = Date.now();
    const findings: Finding[] = [];

    const scanTarget = options.filePath ?? options.cwd;

    const args = [
      "fs",
      "--format",
      "json",
      "--scanners",
      "vuln",
      "--quiet",
      scanTarget,
    ];

    const result = await exec(this.binary, args, {
      cwd: options.cwd,
      timeout: options.timeout ?? 300_000,
    });

    if (result.stdout.trim().length > 0) {
      try {
        const parsed: TrivyResult = JSON.parse(result.stdout);

        for (const target of parsed.Results ?? []) {
          const targetFile = path.isAbsolute(target.Target)
            ? target.Target
            : path.join(options.cwd, target.Target);

          for (const vuln of target.Vulnerabilities ?? []) {
            findings.push(
              this.makeFinding({
                title: `${vuln.VulnerabilityID}: ${vuln.PkgName}@${vuln.InstalledVersion}`,
                description: vuln.Description ?? vuln.Title ?? vuln.VulnerabilityID,
                severity: mapTrivySeverity(vuln.Severity),
                filePath: targetFile,
                lineStart: 1,
                cveId: vuln.VulnerabilityID,
                cweId: vuln.CweIDs?.[0],
                packageName: vuln.PkgName,
                packageVersion: vuln.InstalledVersion,
                fixedVersion: vuln.FixedVersion,
                ruleId: vuln.VulnerabilityID,
                remediation: vuln.FixedVersion
                  ? `Upgrade ${vuln.PkgName} to ${vuln.FixedVersion}`
                  : undefined,
                confidence: "high",
                metadata: {
                  primaryURL: vuln.PrimaryURL,
                  targetType: target.Type,
                },
              })
            );
          }
        }
      } catch {
        return {
          scanner: this.id,
          category: "sca",
          findings: [],
          duration: this.elapsed(start),
          error: `Failed to parse trivy output: ${result.stderr}`,
        };
      }
    }

    return {
      scanner: this.id,
      category: "sca",
      findings,
      duration: this.elapsed(start),
      error: result.exitCode > 1 ? result.stderr : undefined,
    };
  }
}

function mapTrivySeverity(severity: string): Severity {
  switch (severity.toUpperCase()) {
    case "CRITICAL":
      return "critical";
    case "HIGH":
      return "high";
    case "MEDIUM":
      return "medium";
    case "LOW":
      return "low";
    default:
      return "info";
  }
}
