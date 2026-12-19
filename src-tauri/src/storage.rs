use serde_json::Value;
use std::fs;
use std::path::PathBuf;
use tauri::{AppHandle, Manager};

fn snapshot_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("无法定位应用数据目录：{error}"))?;
    fs::create_dir_all(&dir).map_err(|error| format!("无法创建数据目录：{error}"))?;
    Ok(dir.join("focuscode-snapshot.json"))
}

#[tauri::command]
pub fn load_snapshot(app: AppHandle) -> Result<Option<Value>, String> {
    let path = snapshot_path(&app)?;
    if !path.exists() {
        return Ok(None);
    }
    let raw = fs::read_to_string(&path).map_err(|error| format!("读取学习记录失败：{error}"))?;
    let value: Value =
        serde_json::from_str(&raw).map_err(|error| format!("学习记录格式损坏：{error}"))?;
    Ok(Some(value))
}

#[tauri::command]
pub fn save_snapshot(app: AppHandle, snapshot: Value) -> Result<(), String> {
    let path = snapshot_path(&app)?;
    let temporary = path.with_extension("json.tmp");
    let raw = serde_json::to_string_pretty(&snapshot)
        .map_err(|error| format!("序列化学习记录失败：{error}"))?;
    fs::write(&temporary, raw).map_err(|error| format!("写入学习记录失败：{error}"))?;
    fs::rename(&temporary, &path).map_err(|error| format!("替换学习记录失败：{error}"))?;
    Ok(())
}
