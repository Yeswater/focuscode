import { useEffect, useState } from "react";
import type { StorageState } from "../lib/storage";
import { Icon } from "./Icon";

export function StorageNotice({ storage }: { storage: StorageState }) {
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    if (!storage.recoveryRequired) setConfirmReset(false);
  }, [storage.recoveryRequired]);

  if (storage.error) {
    return (
      <aside className="storage-notice is-error" role="alert">
        <div>
          <strong>本地数据需要处理</strong>
          <span>{storage.error}</span>
        </div>
        <div className="storage-notice-actions">
          <button type="button" onClick={() => void storage.retry()}>
            {storage.loading ? "正在重试..." : "重试"}
          </button>
          {storage.recoveryRequired && (
            <button
              type="button"
              className="is-danger"
              disabled={storage.loading}
              onClick={() => {
                if (!confirmReset) {
                  setConfirmReset(true);
                  return;
                }
                void storage.resetRecovery();
              }}
            >
              {confirmReset ? "确认重置学习数据" : "重置..."}
            </button>
          )}
        </div>
      </aside>
    );
  }

  if (storage.loading) {
    return (
      <aside className="storage-notice is-passive" role="status">
        <div>
          <strong>正在读取本地数据</strong>
        </div>
      </aside>
    );
  }

  if (storage.notice) {
    return (
      <aside className="storage-notice is-success" role="status">
        <div>
          <strong>本地数据</strong>
          <span>{storage.notice}</span>
        </div>
        <button
          type="button"
          className="storage-notice-close"
          onClick={storage.dismissNotice}
          aria-label="关闭提示"
        >
          <Icon name="close" size={14} />
        </button>
      </aside>
    );
  }

  if (storage.saving) {
    return (
      <aside className="storage-notice is-passive" role="status">
        <div>
          <strong>正在保存本地数据...</strong>
        </div>
      </aside>
    );
  }

  return null;
}
