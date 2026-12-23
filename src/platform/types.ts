export interface Platform {
  readonly kind: 'tauri' | 'web';
  readSettings(): Promise<string | null>;
  writeSettings(json: string): Promise<void>;
  appVersion(): Promise<string>;
  /** Allowlist: only https://t.me and https://rubika.ir (see deep/13, docs/24). */
  openExternal(url: string): Promise<void>;
}

export interface SettingsStorage {
  read(): Promise<string | null>;
  write(json: string): Promise<void>;
}
