import * as fs from "fs";
import * as path from "path";
import * as yaml from "yaml";
import {
  Finding,
  PolicyResult,
  PolicyViolation,
  Severity,
  SEVERITY_ORDER,
} from "../models/finding";
import { getSettings } from "../config/settings";

interface PolicyConfig {
  max_severity?: Record<string, Severity>;
  max_findings?: Record<Severity, number>;
  require_zero_secrets?: boolean;
  fail_on?: Severity;
}

export class PolicyService {
  private policy: PolicyConfig | undefined;

  loadPolicy(workspaceRoot: string): boolean {
    const settings = getSettings();
    const policyPath = settings.policy.path
      ? settings.policy.path
      : path.join(workspaceRoot, "policy.yaml");

    if (!fs.existsSync(policyPath)) {
      this.policy = undefined;
      return false;
    }

    try {
      const content = fs.readFileSync(policyPath, "utf-8");
      this.policy = yaml.parse(content) as PolicyConfig;
      return true;
    } catch {
      this.policy = undefined;
      return false;
    }
  }

  hasPolicy(): boolean {
    return this.policy !== undefined;
  }

  evaluate(findings: Finding[]): PolicyResult {
    if (!this.policy) {
      return { passed: true, violations: [] };
    }

    const violations: PolicyViolation[] = [];

    // Check require_zero_secrets
    if (this.policy.require_zero_secrets) {
      const secretCount = findings.filter(
        (f) => f.category === "secrets"
      ).length;
      if (secretCount > 0) {
        violations.push({
          rule: "require_zero_secrets",
          message: `Found ${secretCount} secret(s) -- policy requires zero`,
          severity: "critical",
          count: secretCount,
          threshold: 0,
        });
      }
    }

    // Check max_findings per severity
    if (this.policy.max_findings) {
      const bySeverity: Record<string, number> = {};
      for (const f of findings) {
        bySeverity[f.severity] = (bySeverity[f.severity] ?? 0) + 1;
      }

      for (const [severity, max] of Object.entries(this.policy.max_findings)) {
        const count = bySeverity[severity] ?? 0;
        if (count > max) {
          violations.push({
            rule: `max_findings.${severity}`,
            message: `Found ${count} ${severity} findings -- max allowed is ${max}`,
            severity: severity as Severity,
            count,
            threshold: max,
          });
        }
      }
    }

    // Check max_severity per scanner
    if (this.policy.max_severity) {
      for (const [scanner, maxSev] of Object.entries(
        this.policy.max_severity
      )) {
        const scannerFindings = findings.filter((f) => f.scanner === scanner);
        const worstFinding = scannerFindings.find(
          (f) => SEVERITY_ORDER[f.severity] < SEVERITY_ORDER[maxSev]
        );
        if (worstFinding) {
          violations.push({
            rule: `max_severity.${scanner}`,
            message: `${scanner}: found ${worstFinding.severity} finding -- max severity is ${maxSev}`,
            severity: worstFinding.severity,
            count: 1,
            threshold: 0,
          });
        }
      }
    }

    // Check fail_on threshold
    if (this.policy.fail_on) {
      const failCount = findings.filter(
        (f) => SEVERITY_ORDER[f.severity] <= SEVERITY_ORDER[this.policy!.fail_on!]
      ).length;
      if (failCount > 0) {
        violations.push({
          rule: "fail_on",
          message: `Found ${failCount} finding(s) at or above ${this.policy.fail_on} severity`,
          severity: this.policy.fail_on,
          count: failCount,
          threshold: 0,
        });
      }
    }

    return {
      passed: violations.length === 0,
      violations,
    };
  }
}
