use std::env;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

fn executable(name: &str) -> String {
    if cfg!(windows) {
        format!("{name}.exe")
    } else {
        name.to_string()
    }
}

fn resource_root(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .resource_dir()
        .ok()
        .map(|directory| directory.join("resources"))
}

fn bundled_binary(directory: &Path, tool: &str) -> PathBuf {
    directory.join("bin").join(executable(tool))
}

pub fn java_tool(app: &AppHandle, tool: &str) -> PathBuf {
    if let Ok(jre) = env::var("FOCUSCODE_JRE") {
        let candidate = bundled_binary(Path::new(&jre), tool);
        if candidate.exists() {
            return candidate;
        }
    }
    if let Some(root) = resource_root(app) {
        let candidate = bundled_binary(&root.join("jre"), tool);
        if candidate.exists() {
            return candidate;
        }
    }
    PathBuf::from(executable(tool))
}

pub fn media_tool(app: &AppHandle, tool: &str) -> PathBuf {
    let env_key = if tool == "ffmpeg" {
        "FOCUSCODE_FFMPEG"
    } else {
        "FOCUSCODE_FFPROBE"
    };
    if let Ok(value) = env::var(env_key) {
        let candidate = PathBuf::from(value);
        if candidate.exists() {
            return candidate;
        }
    }
    if let Some(root) = resource_root(app) {
        let candidate = bundled_binary(&root.join("ffmpeg"), tool);
        if candidate.exists() {
            return candidate;
        }
    }
    PathBuf::from(executable(tool))
}

pub fn font_file(app: &AppHandle) -> Option<PathBuf> {
    if let Ok(value) = env::var("FOCUSCODE_FONT") {
        let candidate = PathBuf::from(value);
        if candidate.exists() {
            return Some(candidate);
        }
    }
    if let Some(root) = resource_root(app) {
        for name in [
            "NotoSansSC-Regular.otf",
            "NotoSansSC-Regular.ttf",
            "SourceHanSansSC-Regular.otf",
        ] {
            let candidate = root.join("fonts").join(name);
            if candidate.exists() {
                return Some(candidate);
            }
        }
    }
    let system_candidates = if cfg!(target_os = "macos") {
        vec![
            "/System/Library/Fonts/PingFang.ttc",
            "/System/Library/Fonts/STHeiti Light.ttc",
            "/Library/Fonts/Arial Unicode.ttf",
        ]
    } else if cfg!(windows) {
        vec![
            "C:\\Windows\\Fonts\\msyh.ttc",
            "C:\\Windows\\Fonts\\simhei.ttf",
            "C:\\Windows\\Fonts\\simsun.ttc",
        ]
    } else {
        vec![
            "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
            "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
            "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        ]
    };
    system_candidates
        .into_iter()
        .map(PathBuf::from)
        .find(|path| path.exists())
}
