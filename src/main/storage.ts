import { app } from 'electron';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createDefaultConfig } from '../shared/defaults';
import type { BeautifierConfig } from '../shared/types';
import { discoverDefaultPinnedApps } from './appsService';
import { sanitizeConfig } from './validators';

const SCHEMA_VERSION = 4;
const CONFIG_FILE = 'beautifier-config.json';

interface Envelope<T> {
  schemaVersion: number;
  updatedAt: number;
  data: T;
}

function delay(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export class StorageService {
  private readonly dataDir: string;
  private writeQueue: Promise<void> = Promise.resolve();
  private cachedConfig: BeautifierConfig | null = null;

  constructor(baseDir?: string) {
    this.dataDir = path.join(baseDir ?? app.getPath('userData'), 'auradesk-data');
    fs.mkdirSync(this.dataDir, { recursive: true });
  }

  getDataDir(): string {
    return this.dataDir;
  }

  private getConfigPath(): string {
    return path.join(this.dataDir, CONFIG_FILE);
  }

  private createFreshDefault(): BeautifierConfig {
    const base = createDefaultConfig();
    return {
      ...base,
      pinnedApps: discoverDefaultPinnedApps(),
    };
  }

  loadConfig(): BeautifierConfig {
    if (this.cachedConfig) {
      return this.cachedConfig;
    }

    const filePath = this.getConfigPath();
    if (!fs.existsSync(filePath)) {
      const fresh = this.createFreshDefault();
      this.cachedConfig = fresh;
      void this.saveConfig(fresh);
      return fresh;
    }

    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<Envelope<unknown>>;
      if (parsed && parsed.schemaVersion === SCHEMA_VERSION && parsed.data) {
        const sanitized = sanitizeConfig(parsed.data, this.createFreshDefault());
        this.cachedConfig = sanitized;
        return sanitized;
      }
      // Migrate v3 -> v4: preserve all user customizations while enabling upgraded Smart Squircle & 3-slot MRU defaults
      if (parsed && parsed.schemaVersion === 3 && parsed.data && typeof parsed.data === 'object') {
        const prev = parsed.data as Record<string, unknown>;
        const fresh = this.createFreshDefault();
        const migrated = sanitizeConfig(
          {
            ...prev,
            dockIconStyle: 'glass-plate',
            dockRecentLimit: 3,
          },
          fresh
        );
        this.cachedConfig = migrated;
        void this.saveConfig(migrated);
        return migrated;
      }
      // Migrate v2 pinnedApps & stickyNoteText cleanly into v4 Light Liquid Glass defaults
      if (parsed && parsed.schemaVersion === 2 && parsed.data && typeof parsed.data === 'object') {
        const prev = parsed.data as Record<string, unknown>;
        const fresh = this.createFreshDefault();
        const migrated = sanitizeConfig(
          {
            pinnedApps: prev.pinnedApps,
            stickyNoteText: prev.stickyNoteText,
            launchAtLogin: prev.launchAtLogin,
          },
          fresh
        );
        this.cachedConfig = migrated;
        void this.saveConfig(migrated);
        return migrated;
      }
      this.backupCorruptSync(filePath);
    } catch {
      this.backupCorruptSync(filePath);
    }

    const fallback = this.createFreshDefault();
    this.cachedConfig = fallback;
    void this.saveConfig(fallback);
    return fallback;
  }

  private backupCorruptSync(filePath: string): void {
    try {
      fs.renameSync(filePath, `${filePath}.corrupt.${Date.now()}.json`);
    } catch {
      // ignore
    }
  }

  updateConfig(patch: unknown): BeautifierConfig {
    const current = this.loadConfig();
    const merged = sanitizeConfig(
      typeof patch === 'object' && patch !== null
        ? { ...current, ...(patch as Record<string, unknown>) }
        : current,
      current
    );
    this.cachedConfig = merged;
    void this.saveConfig(merged);
    return merged;
  }

  resetConfig(): BeautifierConfig {
    const fresh = this.createFreshDefault();
    this.cachedConfig = fresh;
    void this.saveConfig(fresh);
    return fresh;
  }

  private saveConfig(config: BeautifierConfig): Promise<void> {
    this.writeQueue = this.writeQueue
      .catch(() => undefined)
      .then(() => this.atomicWrite(config));
    return this.writeQueue;
  }

  private async atomicWrite(config: BeautifierConfig): Promise<void> {
    await fsp.mkdir(this.dataDir, { recursive: true });
    const targetPath = this.getConfigPath();
    const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
    const envelope: Envelope<BeautifierConfig> = {
      schemaVersion: SCHEMA_VERSION,
      updatedAt: Date.now(),
      data: config,
    };

    await fsp.writeFile(tmpPath, JSON.stringify(envelope, null, 2), 'utf8');

    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await fsp.rename(tmpPath, targetPath);
        return;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if ((code === 'EPERM' || code === 'EBUSY' || code === 'EACCES') && attempt < 2) {
          await delay(40 * (attempt + 1));
          continue;
        }
        try {
          await fsp.copyFile(tmpPath, targetPath);
          await fsp.unlink(tmpPath).catch(() => undefined);
          return;
        } catch {
          await fsp.unlink(tmpPath).catch(() => undefined);
          throw err;
        }
      }
    }
  }

  async flushAll(): Promise<void> {
    await this.writeQueue.catch(() => undefined);
  }
}
