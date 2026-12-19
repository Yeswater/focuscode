//! 外部链接的出口。
//!
//! Tauri 2 的 WebView 默认不处理 `target="_blank"` 与 `window.open`：未注册新窗口处理器时，
//! wry 会直接丢弃这类请求，桌面端点击外链因此毫无反应。这里在创建主窗口时挂上处理器，
//! 把指向应用之外的请求交给系统默认浏览器，并且从不让外站在应用内开出新窗口。
//!
//! 同窗口的外链（例如题面里没写 target 的链接）不在这里处理：导航处理器同样会收到
//! iframe 的加载请求，却无法区分主框架与子框架，接管它会把内嵌播放器的子框架误当成外链。
//! 这类链接由前端统一规范成 `target="_blank"`，见 src/lib/external-links.ts。

use std::process::{Child, Command, Stdio};
use tauri::{
    utils::config::WindowConfig,
    webview::NewWindowResponse,
    AppHandle, Runtime, Url, WebviewWindow, WebviewWindowBuilder,
};

/// 应用自身页面的主机名：开发态由本机 Vite 提供，Windows 打包后使用 `*.localhost`。
/// macOS / Linux 打包后使用非 http 的 `tauri://` 协议，不会进入 http 分支。
fn is_app_host(host: &str) -> bool {
    host == "localhost"
        || host.ends_with(".localhost")
        || host == "127.0.0.1"
        || host == "[::1]"
}

/// 是否是应当离开应用、交给系统浏览器打开的链接。
fn is_external_link(url: &Url) -> bool {
    matches!(url.scheme(), "http" | "https") && !url.host_str().is_some_and(is_app_host)
}

fn open_externally(url: &Url) {
    if let Err(error) = open_in_default_browser(url.as_str()) {
        eprintln!("FocusCode 无法打开外部链接：{error}");
    }
}

fn open_in_default_browser(url: &str) -> Result<(), String> {
    detach(opener_command(url))
}

/// 不继承标准输入输出地启动，避免子进程句柄挂住窗口或把输出混进终端。
fn spawn_detached(mut command: Command) -> Result<Child, String> {
    command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    command
        .spawn()
        .map_err(|error| format!("无法调用系统浏览器：{error}"))
}

/// 启动后不等待；由另一个线程等它结束并回收。
///
/// 丢弃子进程句柄并不会回收它：没人 `wait` 的子进程退出后会一直留在进程表里，
/// 应用开得越久、点过的外链越多，残留就越多。
fn detach(command: Command) -> Result<(), String> {
    let mut child = spawn_detached(command)?;
    std::thread::spawn(move || match child.wait() {
        Ok(status) if status.success() => {}
        Ok(status) => eprintln!("FocusCode 无法打开外部链接：系统浏览器程序以 {status} 退出。"),
        Err(error) => eprintln!("FocusCode 无法打开外部链接：{error}"),
    });
    Ok(())
}

#[cfg(target_os = "macos")]
fn opener_command(url: &str) -> Command {
    // 写死绝对路径：从 Finder / Dock 启动时 PATH 里不一定有 /usr/bin。
    let mut command = Command::new("/usr/bin/open");
    command.arg(url);
    command
}

#[cfg(target_os = "windows")]
fn opener_command(url: &str) -> Command {
    // 不经过 cmd.exe：URL 里的 & | ^ 等字符不会被当作 shell 语法。
    let program = std::env::var_os("SystemRoot")
        .map(|root| std::path::PathBuf::from(root).join("System32").join("rundll32.exe"))
        .unwrap_or_else(|| std::path::PathBuf::from("rundll32.exe"));
    let mut command = Command::new(program);
    command.args(["url.dll,FileProtocolHandler", url]);
    command
}

#[cfg(all(unix, not(target_os = "macos")))]
fn opener_command(url: &str) -> Command {
    let mut command = Command::new("xdg-open");
    command.arg(url);
    command
}

/// 按 tauri.conf.json 的定义创建主窗口，并挂上外链出口。
///
/// 新窗口处理器只能在构建窗口时注册，所以主窗口在配置里声明为 `create: false`，
/// 由这里代替 Tauri 的自动创建。
pub fn build_main_window<R: Runtime>(
    app: &AppHandle<R>,
    config: &WindowConfig,
) -> tauri::Result<WebviewWindow<R>> {
    WebviewWindowBuilder::from_config(app, config)?
        .on_new_window(|url, _features| {
            if is_external_link(&url) {
                open_externally(&url);
            }
            NewWindowResponse::Deny
        })
        .build()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::time::Duration;

    fn external(raw: &str) -> bool {
        is_external_link(&Url::parse(raw).expect("链接应能解析"))
    }

    #[test]
    fn only_links_outside_the_app_are_external() {
        for url in [
            "https://leetcode.cn/problems/two-sum/solutions/",
            "http://www.nowcoder.com/practice/75e8?tpId=295&tqId=40159",
            "https://www.bilibili.com/video/BV1x",
            "https://next-ai-drawio.jiang.jp/",
            "http://example.com/",
        ] {
            assert!(external(url), "{url} 应视为外链");
        }
        for url in [
            "http://localhost:5173/",
            "http://127.0.0.1:8787/api/health",
            "http://[::1]:5173/",
            "http://tauri.localhost/",
            "http://asset.localhost/videos/a.mp4",
            "tauri://localhost/",
            "about:blank",
            "blob:https://leetcode.cn/1234",
            "file:///etc/hosts",
            "javascript:alert(1)",
            "mailto:someone@example.com",
        ] {
            assert!(!external(url), "{url} 不应视为外链");
        }
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn macos_opener_passes_the_whole_url_as_a_single_argument() {
        let url = "https://www.nowcoder.com/practice/75e8?tpId=295&tqId=40159";
        let command = opener_command(url);
        assert_eq!(command.get_program(), std::ffi::OsStr::new("/usr/bin/open"));
        assert_eq!(
            command.get_args().collect::<Vec<_>>(),
            vec![std::ffi::OsStr::new(url)]
        );
    }

    #[cfg(unix)]
    fn process_is_gone(pid: &str) -> bool {
        for _ in 0..250 {
            let listed = Command::new("ps")
                .args(["-o", "pid=", "-p", pid])
                .output()
                .expect("运行 ps");
            if String::from_utf8_lossy(&listed.stdout).trim().is_empty() {
                return true;
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        false
    }

    #[cfg(unix)]
    #[test]
    fn spawned_opener_gets_the_whole_url_and_is_reaped_after_it_exits() {
        // 替身 opener 用绝对路径启动，测试不会触达系统真实的 open / xdg-open。
        use std::os::unix::fs::PermissionsExt;
        use std::sync::atomic::{AtomicUsize, Ordering};

        static NEXT_ID: AtomicUsize = AtomicUsize::new(0);
        let directory = std::env::temp_dir().join(format!(
            "focuscode-links-test-{}-{}",
            std::process::id(),
            NEXT_ID.fetch_add(1, Ordering::Relaxed)
        ));
        fs::create_dir_all(&directory).expect("创建临时目录");
        let log = directory.join("opened.log");
        let script = directory.join("fake-opener");
        fs::write(
            &script,
            format!(
                "#!/bin/sh\nprintf '%s:%s:%s\\n' \"$$\" \"$#\" \"$1\" >> '{}'\n",
                log.display()
            ),
        )
        .expect("写入替身 opener");
        fs::set_permissions(&script, fs::Permissions::from_mode(0o755)).expect("设置可执行权限");

        let url = "https://leetcode.cn/problems/two-sum/?a=1&b=2";
        let mut command = Command::new(&script);
        command.arg(url);
        detach(command).expect("启动替身 opener");

        let mut opened = String::new();
        for _ in 0..100 {
            if let Ok(text) = fs::read_to_string(&log) {
                if !text.trim().is_empty() {
                    opened = text;
                    break;
                }
            }
            std::thread::sleep(Duration::from_millis(20));
        }
        let _ = fs::remove_dir_all(&directory);
        let (pid, received) = opened
            .trim()
            .split_once(':')
            .expect("替身 opener 应记录自己的进程号");
        assert_eq!(received, format!("1:{url}"));
        // 退出后必须被回收，否则每打开一个链接就在进程表里留下一个僵尸进程。
        assert!(process_is_gone(pid), "替身 opener {pid} 退出后仍留在进程表里");
    }

    #[test]
    fn launching_a_missing_opener_reports_a_readable_error() {
        let error = detach(Command::new("focuscode-missing-opener")).expect_err("程序不存在");
        assert!(error.contains("无法调用系统浏览器"), "{error}");
    }
}
