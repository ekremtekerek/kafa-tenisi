export interface OtaManifest {
  project: { version: string; assets: Record<string, { size: number; md5: string }> };
  version: { version: string };
}
export function manifest(dataDir: string, code: string, rev: number): OtaManifest;
export function prepare(dataDir: string, code: string): void;
