import type { DbAdapter } from "./deps.js";

export class MemoryDbAdapter implements DbAdapter {
  private readonly rows = new Map<string, unknown>();

  async migrate(): Promise<void> {
    return undefined;
  }

  async get<T>(namespace: string, key: string): Promise<T | null> {
    return (this.rows.get(this.key(namespace, key)) as T | undefined) ?? null;
  }

  async put<T>(namespace: string, key: string, value: T): Promise<void> {
    this.rows.set(this.key(namespace, key), value);
  }

  async list<T>(namespace: string): Promise<T[]> {
    const prefix = `${namespace}:`;
    return [...this.rows.entries()]
      .filter(([key]) => key.startsWith(prefix))
      .map(([, value]) => value as T);
  }

  private key(namespace: string, key: string): string {
    return `${namespace}:${key}`;
  }
}
