export type StorageArea = "learning" | "cache" | "agent";

export type DocumentLoadResult = {
  value: unknown | null;
  recovered: boolean;
  message: string | null;
};

export type AreaLoadResult = {
  documents: Record<string, unknown>;
  recovered: boolean;
  message: string | null;
};

export interface StorageAdapter {
  loadArea(area: StorageArea): Promise<AreaLoadResult>;
  loadDocument(
    area: StorageArea,
    name: string,
  ): Promise<DocumentLoadResult>;
  saveDocument(area: StorageArea, name: string, value: unknown): Promise<void>;
  deleteDocument(area: StorageArea, name: string): Promise<void>;
  clearArea(area: StorageArea): Promise<void>;
  loadLegacySnapshot(): Promise<unknown | null>;
  resetLearningRecovery(): Promise<void>;
}

export class PersistenceError extends Error {
  readonly code: "corrupt" | "unavailable" | "write-failed";

  constructor(
    code: PersistenceError["code"],
    message: string,
  ) {
    super(message);
    this.name = "PersistenceError";
    this.code = code;
  }
}
