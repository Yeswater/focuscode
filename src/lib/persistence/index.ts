import { isTauriRuntime } from "../runtime";
import { nativeAdapter } from "./native";
import { SerialQueue } from "./queue";
import type {
  DocumentLoadResult,
  StorageAdapter,
  StorageArea,
} from "./types";
import { webAdapter } from "./web";

export { PersistenceError } from "./types";
export type { DocumentLoadResult, StorageArea } from "./types";

let queue = new SerialQueue();
type IssueListener = (message: string) => void;
const issueListeners = new Set<IssueListener>();
const retryHandlers = new Set<() => Promise<void>>();
const documentCache = new Map<string, DocumentLoadResult>();

function documentKey(area: StorageArea, name: string) {
  return `${area}:${name}`;
}

function adapter(): StorageAdapter {
  return isTauriRuntime() ? nativeAdapter : webAdapter;
}

export function loadDocument(
  area: StorageArea,
  name: string,
): Promise<DocumentLoadResult> {
  const key = documentKey(area, name);
  const cached = documentCache.get(key);
  if (cached) return Promise.resolve({ ...cached });
  return queue.run(async () => {
    const current = documentCache.get(key);
    if (current) return { ...current };
    const result = await adapter().loadDocument(area, name);
    documentCache.set(key, { ...result });
    return { ...result };
  });
}

export async function preloadArea(area: StorageArea) {
  const result = await queue.run(() => adapter().loadArea(area));
  for (const [name, value] of Object.entries(result.documents)) {
    const key = documentKey(area, name);
    if (!documentCache.has(key)) {
      documentCache.set(key, {
        value,
        recovered: result.recovered,
        message: result.message,
      });
    }
  }
  return result;
}

export function saveDocument(
  area: StorageArea,
  name: string,
  value: unknown,
): Promise<void> {
  const key = documentKey(area, name);
  documentCache.set(key, {
    value,
    recovered: false,
    message: null,
  });
  return queue.run(() => adapter().saveDocument(area, name, value));
}

export function deleteDocument(
  area: StorageArea,
  name: string,
): Promise<void> {
  const key = documentKey(area, name);
  documentCache.delete(key);
  return queue.run(() => adapter().deleteDocument(area, name));
}

export function clearArea(area: StorageArea): Promise<void> {
  for (const key of documentCache.keys()) {
    if (key.startsWith(`${area}:`)) documentCache.delete(key);
  }
  return queue.run(() => adapter().clearArea(area));
}

export function loadLegacySnapshot(): Promise<unknown | null> {
  return queue.run(() => adapter().loadLegacySnapshot());
}

export function resetLearningRecovery(): Promise<void> {
  for (const key of documentCache.keys()) {
    if (key.startsWith("learning:")) documentCache.delete(key);
  }
  return queue.run(() => adapter().resetLearningRecovery());
}

export function resetPersistenceQueueForTests() {
  queue = new SerialQueue();
  documentCache.clear();
}

export function peekDocument(area: StorageArea, name: string) {
  return documentCache.get(documentKey(area, name));
}

export function reportPersistenceIssue(message: string) {
  for (const listener of issueListeners) listener(message);
}

export function subscribePersistenceIssues(listener: IssueListener) {
  issueListeners.add(listener);
  return () => {
    issueListeners.delete(listener);
  };
}

export function registerPersistenceRetry(handler: () => Promise<void>) {
  retryHandlers.add(handler);
  return () => {
    retryHandlers.delete(handler);
  };
}

export async function retryPendingPersistence() {
  await Promise.all(Array.from(retryHandlers, (handler) => handler()));
}
