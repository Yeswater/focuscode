use crate::runtime;
use serde::{Deserialize, Serialize};
use std::ffi::OsString;
use std::fs;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tauri::AppHandle;
use wait_timeout::ChildExt;

const MAX_FILES: usize = 8;
const MAX_SOURCE_BYTES: usize = 400_000;
const MAX_STDIN_BYTES: usize = 2_000_000;
const MAX_STDOUT_BYTES: usize = 200_000;
const MAX_STDERR_BYTES: usize = 100_000;

#[derive(Deserialize)]
pub struct JavaSourceFile {
    name: String,
    content: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaRunResult {
    ok: bool,
    stage: &'static str,
    stdout: String,
    stderr: String,
    exit_code: Option<i32>,
    timed_out: bool,
    duration_ms: u64,
}

struct ProcessResult {
    stdout: String,
    stderr: String,
    exit_code: Option<i32>,
    timed_out: bool,
}

fn valid_source_name(name: &str) -> bool {
    if !name.ends_with(".java") || name.len() <= 5 {
        return false;
    }
    let stem = &name[..name.len() - 5];
    let mut chars = stem.chars();
    match chars.next() {
        Some(first) if first.is_ascii_alphabetic() || first == '_' || first == '$' => {}
        _ => return false,
    }
    chars.all(|ch| ch.is_ascii_alphanumeric() || ch == '_' || ch == '$')
}

fn valid_main_class(name: &str) -> bool {
    let mut chars = name.chars();
    match chars.next() {
        Some(first) if first.is_ascii_alphabetic() || first == '_' || first == '$' => {}
        _ => return false,
    }
    chars.all(|ch| ch.is_ascii_alphanumeric() || ch == '_' || ch == '$')
}

fn read_limited<R: Read>(mut reader: R, limit: usize) -> String {
    let mut collected = Vec::new();
    let mut buffer = [0_u8; 8192];
    let mut total = 0_usize;
    loop {
        match reader.read(&mut buffer) {
            Ok(0) | Err(_) => break,
            Ok(count) => {
                if total < limit {
                    let remaining = limit - total;
                    let take = remaining.min(count);
                    collected.extend_from_slice(&buffer[..take]);
                    total += take;
                }
            }
        }
    }
    String::from_utf8_lossy(&collected).into_owned()
}

fn run_process(
    program: &Path,
    args: &[OsString],
    cwd: &Path,
    stdin: Option<&str>,
    timeout_ms: u64,
) -> Result<ProcessResult, String> {
    let mut command = Command::new(program);
    command
        .args(args)
        .current_dir(cwd)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .env("LANG", "C.UTF-8")
        .env("LC_ALL", "C.UTF-8");
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    let mut child = command
        .spawn()
        .map_err(|error| format!("无法启动 {}：{error}", program.display()))?;
    if let Some(mut pipe) = child.stdin.take() {
        if let Some(input) = stdin {
            let _ = pipe.write_all(input.as_bytes());
        }
    }
    let stdout_pipe = child.stdout.take();
    let stderr_pipe = child.stderr.take();
    let stdout_handle = thread::spawn(move || {
        stdout_pipe
            .map(|pipe| read_limited(pipe, MAX_STDOUT_BYTES))
            .unwrap_or_default()
    });
    let stderr_handle = thread::spawn(move || {
        stderr_pipe
            .map(|pipe| read_limited(pipe, MAX_STDERR_BYTES))
            .unwrap_or_default()
    });
    let waited = child
        .wait_timeout(Duration::from_millis(timeout_ms))
        .map_err(|error| format!("等待子进程失败：{error}"))?;
    let timed_out = waited.is_none();
    let exit_code = if let Some(status) = waited {
        status.code()
    } else {
        let _ = child.kill();
        let _ = child.wait();
        None
    };
    let stdout = stdout_handle.join().unwrap_or_default();
    let stderr = stderr_handle.join().unwrap_or_default();
    Ok(ProcessResult {
        stdout,
        stderr,
        exit_code,
        timed_out,
    })
}

fn unique_workdir() -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    std::env::temp_dir().join(format!(
        "focuscode-java-{}-{nanos}",
        std::process::id()
    ))
}

#[tauri::command]
pub async fn judge_java(
    app: AppHandle,
    files: Vec<JavaSourceFile>,
    main_class: String,
    stdin: String,
) -> Result<JavaRunResult, String> {
    if files.is_empty() {
        return Err("没有可编译的 Java 源码。".to_string());
    }
    if files.len() > MAX_FILES {
        return Err("源码文件数量超过限制。".to_string());
    }
    if !valid_main_class(&main_class) {
        return Err("主类名不合法。".to_string());
    }
    if stdin.len() > MAX_STDIN_BYTES {
        return Err("测试数据体积超过限制。".to_string());
    }
    let mut total_bytes = 0_usize;
    for file in &files {
        if !valid_source_name(&file.name) {
            return Err(format!("文件名不合法：{}", file.name));
        }
        total_bytes += file.content.len();
    }
    if total_bytes > MAX_SOURCE_BYTES {
        return Err("源码体积超过限制。".to_string());
    }

    let started = Instant::now();
    let workdir = unique_workdir();
    let classes = workdir.join("classes");
    fs::create_dir_all(&classes).map_err(|error| format!("创建临时目录失败：{error}"))?;

    let result = (|| -> Result<JavaRunResult, String> {
        let mut source_paths = Vec::new();
        for file in &files {
            let path = workdir.join(&file.name);
            fs::write(&path, &file.content)
                .map_err(|error| format!("写入 {} 失败：{error}", file.name))?;
            source_paths.push(OsString::from(path));
        }
        let mut compile_args: Vec<OsString> = vec![
            OsString::from("-encoding"),
            OsString::from("UTF-8"),
            OsString::from("-d"),
            OsString::from(&classes),
        ];
        compile_args.extend(source_paths);
        let javac = runtime::java_tool(&app, "javac");
        let compile = run_process(&javac, &compile_args, &workdir, None, 15_000)?;
        if compile.timed_out || compile.exit_code != Some(0) {
            return Ok(JavaRunResult {
                ok: false,
                stage: "compile",
                stdout: compile.stdout,
                stderr: compile.stderr,
                exit_code: compile.exit_code,
                timed_out: compile.timed_out,
                duration_ms: started.elapsed().as_millis() as u64,
            });
        }
        let java = runtime::java_tool(&app, "java");
        let run_args = vec![
            OsString::from("-Xmx256m"),
            OsString::from("-XX:+UseSerialGC"),
            OsString::from("-Dfile.encoding=UTF-8"),
            OsString::from("-cp"),
            OsString::from(&classes),
            OsString::from(&main_class),
        ];
        let run = run_process(&java, &run_args, &workdir, Some(&stdin), 8_000)?;
        Ok(JavaRunResult {
            ok: !run.timed_out && run.exit_code == Some(0),
            stage: "run",
            stdout: run.stdout,
            stderr: run.stderr,
            exit_code: run.exit_code,
            timed_out: run.timed_out,
            duration_ms: started.elapsed().as_millis() as u64,
        })
    })();
    let _ = fs::remove_dir_all(&workdir);
    result
}
