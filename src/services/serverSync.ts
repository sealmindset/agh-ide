import * as vscode from "vscode";
import { Finding } from "../models/finding";
import { getSettings, TokenManager } from "../config/settings";

interface ServerFindingsResponse {
  findings: ServerFinding[];
  total: number;
}

interface ServerFinding {
  finding_uuid: string;
  title: string;
  description: string;
  severity: string;
  scanner_name: string;
  finding_type: string;
  file_path: string;
  line_start: number;
  line_end: number;
  code_snippet?: string;
  cve_id?: string;
  cwe_id?: string;
  package_name?: string;
  package_version?: string;
  fixed_version?: string;
  status: string;
  rule_id?: string;
  ai_remediation_text?: string;
}

interface ServerPolicyResponse {
  content: string;
  format: string;
}

export class ServerSyncService {
  private outputChannel: vscode.OutputChannel;
  private tokenManager: TokenManager;

  constructor(outputChannel: vscode.OutputChannel, tokenManager: TokenManager) {
    this.outputChannel = outputChannel;
    this.tokenManager = tokenManager;
  }

  async isConfigured(): Promise<boolean> {
    return this.tokenManager.isServerConfigured();
  }

  private async getAuthHeaders(): Promise<Record<string, string>> {
    const settings = getSettings();
    const token = await this.tokenManager.getToken();
    return {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "X-Organization-ID": settings.server.organizationId,
    };
  }

  async pushFindings(findings: Finding[], repoName: string): Promise<boolean> {
    if (!(await this.isConfigured())) {
      this.outputChannel.appendLine(
        "[Server] Not configured -- skipping push"
      );
      return false;
    }

    const settings = getSettings();

    try {
      const headers = await this.getAuthHeaders();
      const response = await fetch(
        `${settings.server.url}/api/v1/findings/bulk`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            repository: repoName,
            scan_source: "agh-ide",
            findings: findings.map((f) => ({
              title: f.title,
              description: f.description,
              severity: f.severity,
              scanner_name: f.scanner,
              finding_type: f.category,
              file_path: f.filePath,
              line_start: f.lineStart,
              line_end: f.lineEnd,
              code_snippet: f.codeSnippet,
              cve_id: f.cveId,
              cwe_id: f.cweId,
              package_name: f.packageName,
              package_version: f.packageVersion,
              fixed_version: f.fixedVersion,
              rule_id: f.ruleId,
              status: f.status,
            })),
          }),
        }
      );

      if (!response.ok) {
        this.outputChannel.appendLine(
          `[Server] Push failed: ${response.status} ${response.statusText}`
        );
        return false;
      }

      this.outputChannel.appendLine(
        `[Server] Pushed ${findings.length} findings to server`
      );
      return true;
    } catch (err) {
      this.outputChannel.appendLine(
        `[Server] Push error: ${err instanceof Error ? err.message : String(err)}`
      );
      return false;
    }
  }

  async pullFindings(repoName: string): Promise<Finding[]> {
    if (!(await this.isConfigured())) {
      return [];
    }

    const settings = getSettings();

    try {
      const headers = await this.getAuthHeaders();
      const response = await fetch(
        `${settings.server.url}/api/v1/findings?repository=${encodeURIComponent(repoName)}&status=open`,
        { headers }
      );

      if (!response.ok) {
        this.outputChannel.appendLine(
          `[Server] Pull failed: ${response.status} ${response.statusText}`
        );
        return [];
      }

      const data = (await response.json()) as ServerFindingsResponse;
      return data.findings.map((sf) => this.toFinding(sf));
    } catch (err) {
      this.outputChannel.appendLine(
        `[Server] Pull error: ${err instanceof Error ? err.message : String(err)}`
      );
      return [];
    }
  }

  async pullPolicy(): Promise<string | undefined> {
    if (!(await this.isConfigured())) {
      return undefined;
    }

    const settings = getSettings();

    try {
      const headers = await this.getAuthHeaders();
      const response = await fetch(
        `${settings.server.url}/api/v1/policy`,
        { headers }
      );

      if (!response.ok) {
        this.outputChannel.appendLine(
          `[Server] Policy pull failed: ${response.status}`
        );
        return undefined;
      }

      const data = (await response.json()) as ServerPolicyResponse;
      this.outputChannel.appendLine("[Server] Pulled policy from server");
      return data.content;
    } catch (err) {
      this.outputChannel.appendLine(
        `[Server] Policy pull error: ${err instanceof Error ? err.message : String(err)}`
      );
      return undefined;
    }
  }

  private toFinding(sf: ServerFinding): Finding {
    return {
      id: sf.finding_uuid,
      scanner: sf.scanner_name,
      category: (sf.finding_type as Finding["category"]) ?? "sast",
      severity: (sf.severity as Finding["severity"]) ?? "medium",
      title: sf.title,
      description: sf.description,
      filePath: sf.file_path,
      lineStart: sf.line_start,
      lineEnd: sf.line_end,
      codeSnippet: sf.code_snippet,
      cveId: sf.cve_id,
      cweId: sf.cwe_id,
      packageName: sf.package_name,
      packageVersion: sf.package_version,
      fixedVersion: sf.fixed_version,
      ruleId: sf.rule_id,
      remediation: sf.ai_remediation_text,
      status: (sf.status as Finding["status"]) ?? "open",
    };
  }
}
