use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, MutexGuard, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

const LEARNING_DB: &str = "focuscode-learning.db";
const LEARNING_BACKUP: &str = "focuscode-learning.backup.json";
const RECOVERY_MARKER: &str = "focuscode-learning.recovery-needed";
const CACHE_FILE: &str = "focuscode-cache.json";
const AGENT_FILE: &str = "focuscode-agent.json";
const LEGACY_SNAPSHOT: &str = "focuscode-snapshot.json";
const BACKUP_VERSION: u64 = 1;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadResponse {
    value: Option<Value>,
    recovered: bool,
    message: Option<String>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AreaLoadResponse {
    documents: serde_json::Map<String, Value>,
    recovered: bool,
    message: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct BackupDocument {
    name: String,
    value: Value,
    updated_at: u64,
}

#[derive(Serialize)]
struct BackupFile {
    version: u64,
    saved_at: u64,
    documents: Vec<BackupDocument>,
}

fn storage_lock() -> MutexGuard<'static, ()> {
    static LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    match LOCK.get_or_init(|| Mutex::new(())).lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    }
}

fn data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("无法定位应用数据目录：{error}"))?;
    fs::create_dir_all(&dir).map_err(|error| format!("无法创建数据目录：{error}"))?;
    Ok(dir)
}

fn now_millis() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis() as u64
}

fn atomic_write(path: &Path, raw: &str) -> Result<(), String> {
    let temporary = path.with_extension(format!("tmp-{}", now_millis()));
    fs::write(&temporary, raw).map_err(|error| format!("写入临时文件失败：{error}"))?;
    replace_file(&temporary, path)
}

#[cfg(not(target_os = "windows"))]
fn replace_file(temporary: &Path, target: &Path) -> Result<(), String> {
    fs::rename(temporary, target).map_err(|error| {
        let _ = fs::remove_file(temporary);
        format!("替换文件失败：{error}")
    })
}

#[cfg(target_os = "windows")]
fn replace_file(temporary: &Path, target: &Path) -> Result<(), String> {
    let previous = target.with_extension(format!("old-{}", now_millis()));
    let had_previous = target.exists();
    if had_previous {
        fs::rename(target, &previous).map_err(|error| format!("备份旧文件失败：{error}"))?;
    }
    match fs::rename(temporary, target) {
        Ok(()) => {
            if had_previous {
                let _ = fs::remove_file(previous);
            }
            Ok(())
        }
        Err(error) => {
            let _ = fs::remove_file(temporary);
            if had_previous {
                let _ = fs::rename(previous, target);
            }
            Err(format!("替换文件失败：{error}"))
        }
    }
}

fn open_learning_db(path: &Path) -> Result<Connection, String> {
    let connection =
        Connection::open(path).map_err(|error| format!("打开学习数据库失败：{error}"))?;
    connection
        .execute_batch(
            "PRAGMA foreign_keys = ON;
             CREATE TABLE IF NOT EXISTS documents (
               name TEXT PRIMARY KEY NOT NULL,
               value TEXT NOT NULL,
               updated_at INTEGER NOT NULL
             );",
        )
        .map_err(|error| format!("初始化学习数据库失败：{error}"))?;
    Ok(connection)
}

fn write_learning_document(
    directory: &Path,
    name: &str,
    value: Option<&Value>,
) -> Result<(), String> {
    let db_path = directory.join(LEARNING_DB);
    if directory.join(RECOVERY_MARKER).exists() {
        return Err(
            "学习数据正在等待恢复确认，已停止自动写入。请先恢复或重置学习数据。".to_string(),
        );
    }

    let mut connection = open_learning_db(&db_path)?;
    let transaction = connection
        .transaction()
        .map_err(|error| format!("开始学习数据事务失败：{error}"))?;
    match value {
        Some(value) => {
            let raw = serde_json::to_string(value)
                .map_err(|error| format!("序列化学习数据失败：{error}"))?;
            transaction
                .execute(
                    "INSERT INTO documents(name, value, updated_at) VALUES (?1, ?2, ?3)
                     ON CONFLICT(name) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                    params![name, raw, now_millis() as i64],
                )
                .map_err(|error| format!("写入学习数据失败：{error}"))?;
        }
        None => {
            transaction
                .execute("DELETE FROM documents WHERE name = ?1", params![name])
                .map_err(|error| format!("删除学习数据失败：{error}"))?;
        }
    }
    transaction
        .commit()
        .map_err(|error| format!("提交学习数据事务失败：{error}"))?;
    drop(connection);
    write_learning_backup(directory)
}

fn write_learning_backup(directory: &Path) -> Result<(), String> {
    let db_path = directory.join(LEARNING_DB);
    let connection = open_learning_db(&db_path)?;
    let mut statement = connection
        .prepare("SELECT name, value, updated_at FROM documents ORDER BY name")
        .map_err(|error| format!("读取学习数据失败：{error}"))?;
    let rows = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, String>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, i64>(2)?,
            ))
        })
        .map_err(|error| format!("查询学习数据失败：{error}"))?;
    let mut documents = Vec::new();
    for row in rows {
        let (name, raw, updated_at) =
            row.map_err(|error| format!("读取学习数据行失败：{error}"))?;
        let value =
            serde_json::from_str(&raw).map_err(|error| format!("学习备份序列化失败：{error}"))?;
        documents.push(BackupDocument {
            name,
            value,
            updated_at: updated_at.max(0) as u64,
        });
    }
    drop(statement);
    let backup = BackupFile {
        version: BACKUP_VERSION,
        saved_at: now_millis(),
        documents,
    };
    let raw = serde_json::to_string_pretty(&backup)
        .map_err(|error| format!("生成学习备份失败：{error}"))?;
    atomic_write(&directory.join(LEARNING_BACKUP), &raw)
}

fn parse_backup(path: &Path) -> Result<Vec<(String, String, i64)>, String> {
    let raw = fs::read_to_string(path).map_err(|error| format!("读取学习备份失败：{error}"))?;
    let parsed: Value =
        serde_json::from_str(&raw).map_err(|error| format!("学习备份格式损坏：{error}"))?;
    if parsed.get("version").and_then(Value::as_u64) != Some(BACKUP_VERSION) {
        return Err("学习备份版本不受支持。".to_string());
    }
    let documents = parsed
        .get("documents")
        .and_then(Value::as_array)
        .ok_or_else(|| "学习备份缺少 documents。".to_string())?;
    let mut rows = Vec::with_capacity(documents.len());
    for document in documents {
        let name = document
            .get("name")
            .and_then(Value::as_str)
            .filter(|name| !name.is_empty())
            .ok_or_else(|| "学习备份包含无效文档名。".to_string())?;
        let value = document
            .get("value")
            .ok_or_else(|| format!("学习备份文档 {name} 缺少内容。"))?;
        let raw = serde_json::to_string(value)
            .map_err(|error| format!("恢复学习备份失败：{error}"))?;
        let updated_at = document
            .get("updatedAt")
            .and_then(Value::as_u64)
            .unwrap_or_default()
            .min(i64::MAX as u64) as i64;
        rows.push((name.to_string(), raw, updated_at));
    }
    Ok(rows)
}

fn quarantine(path: &Path, suffix: &str) {
    if path.exists() {
        let name = path
            .file_name()
            .and_then(|value| value.to_str())
            .unwrap_or("focuscode-storage");
        let target = path.with_file_name(format!("{name}.{suffix}-{}", now_millis()));
        let _ = fs::rename(path, target);
    }
}

fn mark_recovery_needed(directory: &Path, reason: &str) {
    let message =
        format!("{reason}。原文件已隔离，应用没有覆盖它。请重试恢复，或确认重置学习数据。");
    let _ = atomic_write(&directory.join(RECOVERY_MARKER), &message);
}

fn recover_learning_database(directory: &Path, cause: String) -> Result<LoadResponse, String> {
    let db_path = directory.join(LEARNING_DB);
    quarantine(&db_path, "corrupt");
    for suffix in ["-journal", "-wal", "-shm"] {
        quarantine(
            &PathBuf::from(format!("{}{}", db_path.display(), suffix)),
            "corrupt",
        );
    }

    let backup_path = directory.join(LEARNING_BACKUP);
    let rows = match parse_backup(&backup_path) {
        Ok(rows) if !rows.is_empty() => rows,
        Ok(_) | Err(_) => {
            mark_recovery_needed(directory, &cause);
            return Err(format!(
                "{cause}。没有可用的学习备份；原文件已隔离，未用空数据覆盖。"
            ));
        }
    };
    let restored_path = directory.join(format!("learning-restore-{}.db", now_millis()));
    let mut connection = open_learning_db(&restored_path)?;
    let transaction = connection
        .transaction()
        .map_err(|error| format!("开始恢复事务失败：{error}"))?;
    for (name, raw, updated_at) in rows {
        transaction
            .execute(
                "INSERT INTO documents(name, value, updated_at) VALUES (?1, ?2, ?3)",
                params![name, raw, updated_at],
            )
            .map_err(|error| format!("恢复学习备份失败：{error}"))?;
    }
    transaction
        .commit()
        .map_err(|error| format!("提交恢复事务失败：{error}"))?;
    drop(connection);
    fs::rename(&restored_path, &db_path).map_err(|error| format!("替换恢复数据库失败：{error}"))?;
    write_learning_backup(directory)?;
    let value = read_learning_document_from_db(&db_path, "snapshot")?;
    Ok(LoadResponse {
        value,
        recovered: true,
        message: Some(format!("{cause}，已从最近可用备份恢复学习数据。")),
    })
}

fn read_learning_document_from_db(path: &Path, name: &str) -> Result<Option<Value>, String> {
    let connection = open_learning_db(path)?;
    let raw: Option<String> = connection
        .query_row(
            "SELECT value FROM documents WHERE name = ?1",
            params![name],
            |row| row.get(0),
        )
        .optional()
        .map_err(|error| format!("读取学习数据失败：{error}"))?;
    raw.map(|raw| serde_json::from_str(&raw).map_err(|error| format!("学习数据格式损坏：{error}")))
        .transpose()
}

fn read_learning_area_from_db(
    path: &Path,
) -> Result<serde_json::Map<String, Value>, String> {
    let connection = open_learning_db(path)?;
    let mut statement = connection
        .prepare("SELECT name, value FROM documents ORDER BY name")
        .map_err(|error| format!("读取学习数据失败：{error}"))?;
    let rows = statement
        .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))
        .map_err(|error| format!("查询学习数据失败：{error}"))?;
    let mut documents = serde_json::Map::new();
    for row in rows {
        let (name, raw) = row.map_err(|error| format!("读取学习数据行失败：{error}"))?;
        let value =
            serde_json::from_str(&raw).map_err(|error| format!("学习数据格式损坏：{error}"))?;
        documents.insert(name, value);
    }
    Ok(documents)
}

fn load_learning_document(directory: &Path, name: &str) -> Result<LoadResponse, String> {
    let db_path = directory.join(LEARNING_DB);
    if directory.join(RECOVERY_MARKER).exists() {
        let message = fs::read_to_string(directory.join(RECOVERY_MARKER))
            .unwrap_or_else(|_| "学习数据等待恢复确认。".to_string());
        return Err(message);
    }
    if !db_path.exists() {
        return Ok(LoadResponse {
            value: None,
            recovered: false,
            message: None,
        });
    }
    match read_learning_document_from_db(&db_path, name) {
        Ok(value) => Ok(LoadResponse {
            value,
            recovered: false,
            message: None,
        }),
        Err(error) => recover_learning_database(directory, error),
    }
}

fn load_learning_area(directory: &Path) -> Result<AreaLoadResponse, String> {
    let db_path = directory.join(LEARNING_DB);
    if directory.join(RECOVERY_MARKER).exists() {
        let message = fs::read_to_string(directory.join(RECOVERY_MARKER))
            .unwrap_or_else(|_| "学习数据等待恢复确认。".to_string());
        return Err(message);
    }
    if !db_path.exists() {
        return Ok(AreaLoadResponse {
            documents: serde_json::Map::new(),
            recovered: false,
            message: None,
        });
    }
    match read_learning_area_from_db(&db_path) {
        Ok(documents) => Ok(AreaLoadResponse {
            documents,
            recovered: false,
            message: None,
        }),
        Err(error) => {
            let recovery = recover_learning_database(directory, error)?;
            let documents = read_learning_area_from_db(&db_path)?;
            Ok(AreaLoadResponse {
                documents,
                recovered: true,
                message: recovery.message,
            })
        }
    }
}

fn load_cache_area(directory: &Path) -> Result<AreaLoadResponse, String> {
    let path = directory.join(CACHE_FILE);
    if !path.exists() {
        return Ok(AreaLoadResponse {
            documents: serde_json::Map::new(),
            recovered: false,
            message: None,
        });
    }
    let parsed = fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|value| value.get("documents").cloned());
    match parsed {
        Some(Value::Object(documents)) => Ok(AreaLoadResponse {
            documents,
            recovered: false,
            message: None,
        }),
        _ => {
            quarantine(&path, "corrupt");
            Ok(AreaLoadResponse {
                documents: serde_json::Map::new(),
                recovered: true,
                message: Some(
                    "生成缓存损坏，已隔离并重新建立；学习记录不受影响。".to_string(),
                ),
            })
        }
    }
}

fn load_cache_document(directory: &Path, name: &str) -> Result<LoadResponse, String> {
    let path = directory.join(CACHE_FILE);
    if !path.exists() {
        return Ok(LoadResponse {
            value: None,
            recovered: false,
            message: None,
        });
    }
    let parsed = fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|value| value.get("documents").cloned());
    match parsed {
        Some(Value::Object(mut documents)) => Ok(LoadResponse {
            value: documents.remove(name),
            recovered: false,
            message: None,
        }),
        _ => {
            quarantine(&path, "corrupt");
            Ok(LoadResponse {
                value: None,
                recovered: true,
                message: Some(
                    "生成缓存损坏，已隔离并重新建立；学习记录不受影响。".to_string(),
                ),
            })
        }
    }
}

fn write_cache_document(
    directory: &Path,
    name: &str,
    value: Option<&Value>,
) -> Result<(), String> {
    let path = directory.join(CACHE_FILE);
    let mut documents = match fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|value| value.get("documents").cloned())
    {
        Some(Value::Object(documents)) => documents,
        _ => serde_json::Map::new(),
    };
    match value {
        Some(value) => {
            documents.insert(name.to_string(), value.clone());
        }
        None => {
            documents.remove(name);
        }
    }
    let raw = serde_json::to_string_pretty(&json!({
        "version": 1,
        "savedAt": now_millis(),
        "documents": documents,
    }))
    .map_err(|error| format!("序列化生成缓存失败：{error}"))?;
    atomic_write(&path, &raw)
}

fn load_agent_area(directory: &Path) -> Result<AreaLoadResponse, String> {
    let path = directory.join(AGENT_FILE);
    if !path.exists() {
        return Ok(AreaLoadResponse {
            documents: serde_json::Map::new(),
            recovered: false,
            message: None,
        });
    }
    let parsed = fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|value| value.get("documents").cloned());
    match parsed {
        Some(Value::Object(documents)) => Ok(AreaLoadResponse {
            documents,
            recovered: false,
            message: None,
        }),
        _ => {
            quarantine(&path, "corrupt");
            Ok(AreaLoadResponse {
                documents: serde_json::Map::new(),
                recovered: true,
                message: Some("教练会话数据损坏，已隔离并重新建立。".to_string()),
            })
        }
    }
}

fn load_agent_document(directory: &Path, name: &str) -> Result<LoadResponse, String> {
    let path = directory.join(AGENT_FILE);
    if !path.exists() {
        return Ok(LoadResponse {
            value: None,
            recovered: false,
            message: None,
        });
    }
    let parsed = fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|value| value.get("documents").cloned());
    match parsed {
        Some(Value::Object(mut documents)) => Ok(LoadResponse {
            value: documents.remove(name),
            recovered: false,
            message: None,
        }),
        _ => {
            quarantine(&path, "corrupt");
            Ok(LoadResponse {
                value: None,
                recovered: true,
                message: Some("教练会话数据损坏，已隔离并重新建立。".to_string()),
            })
        }
    }
}

fn write_agent_document(
    directory: &Path,
    name: &str,
    value: Option<&Value>,
) -> Result<(), String> {
    let path = directory.join(AGENT_FILE);
    let mut documents = match fs::read_to_string(&path)
        .ok()
        .and_then(|raw| serde_json::from_str::<Value>(&raw).ok())
        .and_then(|value| value.get("documents").cloned())
    {
        Some(Value::Object(documents)) => documents,
        _ => serde_json::Map::new(),
    };
    match value {
        Some(value) => {
            documents.insert(name.to_string(), value.clone());
        }
        None => {
            documents.remove(name);
        }
    }
    let raw = serde_json::to_string_pretty(&json!({
        "version": 1,
        "savedAt": now_millis(),
        "documents": documents,
    }))
    .map_err(|error| format!("序列化教练会话失败：{error}"))?;
    atomic_write(&path, &raw)
}

#[tauri::command]
pub fn load_area(app: AppHandle, area: String) -> Result<AreaLoadResponse, String> {
    let _guard = storage_lock();
    let directory = data_dir(&app)?;
    match area.as_str() {
        "learning" => load_learning_area(&directory),
        "cache" => load_cache_area(&directory),
        "agent" => load_agent_area(&directory),
        _ => Err(format!("未知存储区域：{area}")),
    }
}

#[tauri::command]
pub fn load_document(app: AppHandle, area: String, name: String) -> Result<LoadResponse, String> {
    let _guard = storage_lock();
    let directory = data_dir(&app)?;
    match area.as_str() {
        "learning" => load_learning_document(&directory, &name),
        "cache" => load_cache_document(&directory, &name),
        "agent" => load_agent_document(&directory, &name),
        _ => Err(format!("未知存储区域：{area}")),
    }
}

#[tauri::command]
pub fn save_document(
    app: AppHandle,
    area: String,
    name: String,
    value: Value,
) -> Result<(), String> {
    let _guard = storage_lock();
    let directory = data_dir(&app)?;
    match area.as_str() {
        "learning" => write_learning_document(&directory, &name, Some(&value)),
        "cache" => write_cache_document(&directory, &name, Some(&value)),
        "agent" => write_agent_document(&directory, &name, Some(&value)),
        _ => Err(format!("未知存储区域：{area}")),
    }
}

#[tauri::command]
pub fn delete_document(app: AppHandle, area: String, name: String) -> Result<(), String> {
    let _guard = storage_lock();
    let directory = data_dir(&app)?;
    match area.as_str() {
        "learning" => write_learning_document(&directory, &name, None),
        "cache" => write_cache_document(&directory, &name, None),
        "agent" => write_agent_document(&directory, &name, None),
        _ => Err(format!("未知存储区域：{area}")),
    }
}

#[tauri::command]
pub fn clear_cache(app: AppHandle) -> Result<(), String> {
    let _guard = storage_lock();
    let directory = data_dir(&app)?;
    let path = directory.join(CACHE_FILE);
    match fs::remove_file(path) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(format!("清理生成缓存失败：{error}")),
    }
    match fs::remove_dir_all(directory.join("videos")) {
        Ok(()) => Ok(()),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
        Err(error) => Err(format!("清理生成视频失败：{error}")),
    }
}

#[tauri::command]
pub fn reset_learning_recovery(app: AppHandle) -> Result<(), String> {
    let _guard = storage_lock();
    let directory = data_dir(&app)?;
    let db_path = directory.join(LEARNING_DB);
    quarantine(&db_path, "reset");
    let legacy_path = directory.join(LEGACY_SNAPSHOT);
    if legacy_path.exists() {
        let preserved = directory.join(format!(
            "focuscode-snapshot.reset-{}.json",
            now_millis()
        ));
        let _ = fs::rename(legacy_path, preserved);
    }
    let _ = fs::remove_file(directory.join(RECOVERY_MARKER));
    open_learning_db(&db_path)?;
    write_learning_backup(&directory)
}

#[tauri::command]
pub fn load_legacy_snapshot(app: AppHandle) -> Result<Option<Value>, String> {
    let _guard = storage_lock();
    let path = data_dir(&app)?.join(LEGACY_SNAPSHOT);
    if !path.exists() {
        return Ok(None);
    }
    let raw =
        fs::read_to_string(&path).map_err(|error| format!("读取旧版学习记录失败：{error}"))?;
    serde_json::from_str(&raw)
        .map(Some)
        .map_err(|error| format!("旧版学习记录格式损坏：{error}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn test_directory(label: &str) -> PathBuf {
        let directory = std::env::temp_dir().join(format!(
            "focuscode-storage-{label}-{}-{}",
            std::process::id(),
            now_millis()
        ));
        fs::create_dir_all(&directory).unwrap();
        directory
    }

    #[test]
    fn transaction_and_backup_restore_survive_corruption() {
        let directory = test_directory("restore");
        write_learning_document(
            &directory,
            "snapshot",
            Some(&json!({"notes": {"a": "old"}})),
        )
        .unwrap();
        write_learning_document(
            &directory,
            "snapshot",
            Some(&json!({"notes": {"a": "new"}})),
        )
        .unwrap();
        write_learning_document(&directory, "draft:one", Some(&json!("class One {}"))).unwrap();
        fs::write(directory.join(LEARNING_DB), b"not a sqlite file").unwrap();

        let recovered = load_learning_document(&directory, "snapshot").unwrap();
        assert!(recovered.recovered);
        assert_eq!(recovered.value.unwrap()["notes"]["a"], "new");
        let draft = load_learning_document(&directory, "draft:one").unwrap();
        assert_eq!(draft.value.unwrap(), "class One {}");
        assert!(fs::read_dir(&directory)
            .unwrap()
            .filter_map(Result::ok)
            .any(|entry| entry.file_name().to_string_lossy().contains(".corrupt-")));
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn corruption_without_backup_never_creates_empty_data() {
        let directory = test_directory("blocked");
        fs::write(directory.join(LEARNING_DB), b"broken").unwrap();

        assert!(load_learning_document(&directory, "snapshot").is_err());
        assert!(directory.join(RECOVERY_MARKER).exists());
        assert!(!directory.join(LEARNING_DB).exists());
        assert!(write_learning_document(&directory, "snapshot", Some(&json!({}))).is_err());
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn clearing_cache_keeps_durable_documents() {
        let directory = test_directory("cache");
        write_learning_document(
            &directory,
            "snapshot",
            Some(&json!({"progress": {"one": 1}})),
        )
        .unwrap();
        write_cache_document(
            &directory,
            "generated",
            Some(&json!({"videos": {"one": "x.mp4"}})),
        )
        .unwrap();
        fs::remove_file(directory.join(CACHE_FILE)).unwrap();

        assert_eq!(
            read_learning_document_from_db(&directory.join(LEARNING_DB), "snapshot")
                .unwrap()
                .unwrap()["progress"]["one"],
            1
        );
        assert!(load_cache_document(&directory, "generated")
            .unwrap()
            .value
            .is_none());
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn area_load_returns_preferences_and_drafts_together() {
        let directory = test_directory("area");
        write_learning_document(
            &directory,
            "snapshot",
            Some(&json!({"notes": {"one": "note"}})),
        )
        .unwrap();
        write_learning_document(
            &directory,
            "setting:editor.fontSize",
            Some(&json!(16)),
        )
        .unwrap();
        write_learning_document(
            &directory,
            "draft:one",
            Some(&json!("class One {}")),
        )
        .unwrap();

        let loaded = load_learning_area(&directory).unwrap();
        assert!(!loaded.recovered);
        assert_eq!(loaded.documents["setting:editor.fontSize"], 16);
        assert_eq!(loaded.documents["draft:one"], "class One {}");
        assert_eq!(loaded.documents["snapshot"]["notes"]["one"], "note");
        let _ = fs::remove_dir_all(directory);
    }
}
