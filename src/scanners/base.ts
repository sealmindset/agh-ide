import { Finding, ScanCategory, ScanResult } from "../models/finding";

export interface ScanOptions {
  cwd: string;
  filePath?: string;
  timeout?: number;
  severityFilter?: string;
}

export interface Scanner {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly categories: ScanCategory[];
  readonly binary: string;

  isAvailable(): Promise<boolean>;
  scan(options: ScanOptions): Promise<ScanResult>;
}

export abstract class BaseScanner implements Scanner {
  abstract readonly id: string;
  abstract readonly name: string;
  abstract readonly description: string;
  abstract readonly categories: ScanCategory[];
  abstract readonly binary: string;

  abstract isAvailable(): Promise<boolean>;
  abstract scan(options: ScanOptions): Promise<ScanResult>;

  protected makeFinding(partial: Partial<Finding> & Pick<Finding, "title" | "filePath" | "severity" | "lineStart">): Finding {
    return {
      id: `${this.id}-${partial.filePath}-${partial.lineStart}-${Date.now()}`,
      scanner: this.id,
      category: this.categories[0],
      lineEnd: partial.lineStart,
      description: "",
      status: "open",
      ...partial,
    };
  }

  protected elapsed(start: number): number {
    return Date.now() - start;
  }
}
