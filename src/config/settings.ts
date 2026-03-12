import * as vscode from "vscode";

export interface AghSettings {
  scanners: {
    secrets: { enabled: boolean };
    sast: { enabled: boolean };
    deps: { enabled: boolean };
    iac: { enabled: boolean };
    custom: CustomScannerDef[];
    paths: {
      gitleaks: string;
      semgrep: string;
      trivy: string;
      checkov: string;
    };
  };
  scanOnSave: boolean;
  severityFilter: string;
  server: {
    url: string;
    organizationId: string;
  };
  policy: {
    path: string;
  };
}

export interface CustomScannerDef {
  id: string;
  name: string;
  command: string;
  args: string[];
  parser: "sarif" | "json" | "csv" | "regex";
  categories: string[];
}

export function getSettings(): AghSettings {
  const config = vscode.workspace.getConfiguration("agh-ide");

  return {
    scanners: {
      secrets: { enabled: config.get("scanners.secrets.enabled", true) },
      sast: { enabled: config.get("scanners.sast.enabled", true) },
      deps: { enabled: config.get("scanners.deps.enabled", true) },
      iac: { enabled: config.get("scanners.iac.enabled", true) },
      custom: config.get("scanners.custom", []),
      paths: {
        gitleaks: config.get("scanners.paths.gitleaks", "gitleaks"),
        semgrep: config.get("scanners.paths.semgrep", "semgrep"),
        trivy: config.get("scanners.paths.trivy", "trivy"),
        checkov: config.get("scanners.paths.checkov", "checkov"),
      },
    },
    scanOnSave: config.get("scanOnSave", false),
    severityFilter: config.get("severityFilter", "info"),
    server: {
      url: config.get("server.url", ""),
      organizationId: config.get("server.organizationId", ""),
    },
    policy: {
      path: config.get("policy.path", ""),
    },
  };
}

/**
 * SecretStorage-backed token manager.
 * Tokens are stored in the OS keychain via VS Code's SecretStorage API,
 * never in plaintext settings files.
 */
export class TokenManager {
  private static readonly TOKEN_KEY = "agh-ide.server.token";
  private secretStorage: vscode.SecretStorage;

  constructor(context: vscode.ExtensionContext) {
    this.secretStorage = context.secrets;
  }

  async getToken(): Promise<string | undefined> {
    return this.secretStorage.get(TokenManager.TOKEN_KEY);
  }

  async setToken(token: string): Promise<void> {
    await this.secretStorage.store(TokenManager.TOKEN_KEY, token);
  }

  async deleteToken(): Promise<void> {
    await this.secretStorage.delete(TokenManager.TOKEN_KEY);
  }

  async isServerConfigured(): Promise<boolean> {
    const settings = getSettings();
    const token = await this.getToken();
    return settings.server.url.length > 0 && (token ?? "").length > 0;
  }
}
