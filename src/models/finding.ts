export type Severity = "critical" | "high" | "medium" | "low" | "info";

export type ScanCategory = "secrets" | "sast" | "sca" | "iac";

export type FindingStatus = "open" | "resolved" | "false_positive" | "suppressed";

export interface Finding {
  id: string;
  scanner: string;
  category: ScanCategory;
  severity: Severity;
  title: string;
  description: string;
  filePath: string;
  lineStart: number;
  lineEnd: number;
  column?: number;
  codeSnippet?: string;
  remediation?: string;
  ruleId?: string;
  cweId?: string;
  cveId?: string;
  packageName?: string;
  packageVersion?: string;
  fixedVersion?: string;
  confidence?: "high" | "medium" | "low";
  status: FindingStatus;
  metadata?: Record<string, unknown>;
}

export interface ScanResult {
  scanner: string;
  category: ScanCategory;
  findings: Finding[];
  duration: number;
  error?: string;
}

export interface ScanSummary {
  totalFindings: number;
  bySeverity: Record<Severity, number>;
  byCategory: Record<ScanCategory, number>;
  byScanner: Record<string, number>;
  duration: number;
  scannersRun: string[];
  scannersSkipped: string[];
  scannersErrored: string[];
}

export interface PolicyResult {
  passed: boolean;
  violations: PolicyViolation[];
}

export interface PolicyViolation {
  rule: string;
  message: string;
  severity: Severity;
  count: number;
  threshold: number;
}

export const SEVERITY_ORDER: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

export function severityAtOrAbove(
  severity: Severity,
  threshold: Severity
): boolean {
  return SEVERITY_ORDER[severity] <= SEVERITY_ORDER[threshold];
}
