import { invokeNative } from "../runtime";
import type {
  AreaLoadResult,
  DocumentLoadResult,
  StorageAdapter,
} from "./types";

export const nativeAdapter: StorageAdapter = {
  async loadArea(area) {
    return invokeNative<AreaLoadResult>("load_area", { area });
  },

  async loadDocument(area, name) {
    return invokeNative<DocumentLoadResult>("load_document", {
      area,
      name,
    });
  },

  async saveDocument(area, name, value) {
    await invokeNative("save_document", {
      area,
      name,
      value,
    });
  },

  async deleteDocument(area, name) {
    await invokeNative("delete_document", {
      area,
      name,
    });
  },

  async clearArea(area) {
    if (area === "cache") {
      await invokeNative("clear_cache");
      return;
    }
    throw new Error("学习数据不支持整体清空。");
  },

  async loadLegacySnapshot() {
    return invokeNative<unknown | null>("load_legacy_snapshot");
  },

  async resetLearningRecovery() {
    await invokeNative("reset_learning_recovery");
  },
};
