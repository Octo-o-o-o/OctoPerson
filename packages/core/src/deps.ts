export interface Logger {
  debug(message: string, context?: Record<string, unknown>): void;
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

export interface Config {
  appHome: string;
  privacyMode:
    | "hash_only"
    | "redacted_snippet"
    | "local_summary"
    | "no_evidence_export";
  allowHostCli: boolean;
  airgap: boolean;
}

export interface DbAdapter {
  migrate(): Promise<void>;
  get<T>(namespace: string, key: string): Promise<T | null>;
  put<T>(namespace: string, key: string, value: T): Promise<void>;
  list<T>(namespace: string): Promise<T[]>;
}

export interface ModelProvider {
  readonly name: string;
  complete(
    prompt: string,
    schemaName: string,
    opts?: { timeoutMs?: number },
  ): Promise<unknown>;
  checkCapabilities(): Promise<{ capable: boolean; reason?: string }>;
}

export interface WorkflowPackSummary {
  id: string;
  version: string;
  source: "builtin" | "local";
  sourceDir: string;
  runtimeDir: string;
}

export interface PackResolver {
  readonly sourceDir: string;
  readonly runtimeDir: string;
  listPacks(): Promise<WorkflowPackSummary[]>;
  getPack(id: string): Promise<WorkflowPackSummary>;
  syncToRuntime(
    id: string,
  ): Promise<{ packVersion: string; copiedFiles: number }>;
}

export interface TraceSink {
  record(event: AuditEventInput): Promise<void>;
}

export interface AuditEventInput {
  eventName: string;
  resourceType: string;
  resourceId: string;
  actorId: string;
  payload?: Record<string, unknown>;
  occurredAt?: string;
}

export interface Clock {
  now(): Date;
}

export interface UuidFactory {
  create(): string;
}

export interface HistoryReader {
  readJsonl(
    filePath: string,
  ): AsyncIterable<{ line: string; lineNumber: number; byteOffset: number }>;
}

export interface OctoCoreDeps {
  db: DbAdapter;
  config: Config;
  logger: Logger;
  modelProvider: ModelProvider;
  packResolver: PackResolver;
  traceSink: TraceSink;
  clock: Clock;
  uuid: UuidFactory;
  historyReader: HistoryReader;
}

export function createSilentLogger(): Logger {
  return {
    debug: () => undefined,
    info: () => undefined,
    warn: () => undefined,
    error: () => undefined,
  };
}
