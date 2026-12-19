use crate::{leetcode, nowcoder};
use rand::RngCore;
use serde::Deserialize;
use serde_json::{json, Value};
use std::env;
use std::fs::{self, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use tauri::{AppHandle, Manager};
use tiny_http::{Header, Method, Request, Response, Server, StatusCode};

const DEFAULT_PORT: u16 = 8788;
const MAX_BODY_BYTES: usize = 2 * 1024 * 1024;
static APP_HANDLE: OnceLock<AppHandle> = OnceLock::new();

fn app_handle() -> Option<&'static AppHandle> {
    APP_HANDLE.get()
}

fn clear_login_webview(platform: &'static str) {
    let Some(app) = app_handle().cloned() else {
        return;
    };
    tauri::async_runtime::spawn(async move {
        if platform == "leetcode" {
            let _ = leetcode::clear_login_webview_cookies(&app).await;
        } else {
            let _ = nowcoder::clear_login_webview_cookies(&app).await;
        }
    });
}

#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct ActionEnvelope {
    action: String,
    #[serde(default = "empty_object")]
    payload: Value,
}

fn empty_object() -> Value {
    json!({})
}

fn generate_token() -> String {
    let mut bytes = [0u8; 32];
    rand::rngs::OsRng.fill_bytes(&mut bytes);
    bytes.iter().map(|byte| format!("{byte:02x}")).collect()
}

fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    if left.len() != right.len() {
        return false;
    }
    left.iter()
        .zip(right.iter())
        .fold(0u8, |difference, (left, right)| difference | (left ^ right))
        == 0
}

pub fn shared_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    if let Ok(directory) = env::var("FOCUSCODE_DATA_DIR") {
        if !directory.trim().is_empty() {
            return Ok(PathBuf::from(directory));
        }
    }
    app.path()
        .app_local_data_dir()
        .map_err(|error| format!("无法定位 FocusCode 数据目录：{error}"))
}

fn service_token_path(app: &AppHandle) -> Result<PathBuf, String> {
    if let Ok(path) = env::var("FOCUSCODE_AUTH_TOKEN_FILE") {
        if !path.trim().is_empty() {
            return Ok(PathBuf::from(path));
        }
    }
    Ok(shared_data_dir(app)?.join("auth-service-token"))
}

fn service_port() -> Result<u16, String> {
    match env::var("FOCUSCODE_AUTH_PORT") {
        Ok(raw) if !raw.trim().is_empty() => raw
            .trim()
            .parse::<u16>()
            .ok()
            .filter(|port| *port > 0)
            .ok_or_else(|| "FOCUSCODE_AUTH_PORT 无效。".to_string()),
        _ => Ok(DEFAULT_PORT),
    }
}

fn write_secret_file(path: &Path, content: &str) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| "认证令牌路径无效。".to_string())?;
    fs::create_dir_all(parent).map_err(|error| format!("无法创建认证目录：{error}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(parent, fs::Permissions::from_mode(0o700));
    }
    let temporary = parent.join(format!(
        ".{}.{}.tmp",
        path.file_name()
            .and_then(|name| name.to_str())
            .unwrap_or("auth-token"),
        std::process::id()
    ));
    let mut options = OpenOptions::new();
    options.write(true).create(true).truncate(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    let mut file = options
        .open(&temporary)
        .map_err(|error| format!("无法写入认证令牌：{error}"))?;
    file.write_all(content.as_bytes())
        .map_err(|error| format!("无法写入认证令牌：{error}"))?;
    file.sync_all()
        .map_err(|error| format!("无法同步认证令牌：{error}"))?;
    if path.exists() {
        let _ = fs::remove_file(path);
    }
    fs::rename(&temporary, path).map_err(|error| format!("无法保存认证令牌：{error}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(path, fs::Permissions::from_mode(0o600))
            .map_err(|error| format!("无法设置认证令牌权限：{error}"))?;
    }
    Ok(())
}

fn payload_string<'a>(payload: &'a Value, key: &str) -> Result<&'a str, String> {
    payload
        .get(key)
        .and_then(Value::as_str)
        .ok_or_else(|| format!("缺少参数 {key}。"))
}

fn optional_string<'a>(payload: &'a Value, key: &str) -> Option<&'a str> {
    payload.get(key).and_then(Value::as_str)
}

fn payload_i64(payload: &Value, key: &str) -> Result<i64, String> {
    payload
        .get(key)
        .and_then(|value| {
            value
                .as_i64()
                .or_else(|| value.as_str().and_then(|text| text.trim().parse().ok()))
        })
        .ok_or_else(|| format!("缺少有效参数 {key}。"))
}

fn optional_i64(payload: &Value, key: &str) -> Result<Option<i64>, String> {
    match payload.get(key) {
        None | Some(Value::Null) => Ok(None),
        Some(_) => payload_i64(payload, key).map(Some),
    }
}

fn dispatch(action: &str, payload: Value) -> Result<Value, String> {
    if !payload.is_object() {
        return Err("请求参数必须是对象。".into());
    }
    match action {
        "leetcode_account" => serde_json::to_value(leetcode::service_account()?)
            .map_err(|error| format!("序列化 LeetCode 账号失败：{error}")),
        "leetcode_restore_session" => serde_json::to_value(leetcode::service_restore_session()?)
            .map_err(|error| format!("序列化 LeetCode 账号失败：{error}")),
        "leetcode_import_session" => {
            let cookie = payload_string(&payload, "cookie")?;
            serde_json::to_value(leetcode::service_import_cookie(cookie)?)
                .map_err(|error| format!("序列化 LeetCode 账号失败：{error}"))
        }
        "leetcode_logout" => {
            let account = leetcode::service_logout()?;
            clear_login_webview("leetcode");
            serde_json::to_value(account)
                .map_err(|error| format!("序列化 LeetCode 账号失败：{error}"))
        }
        "leetcode_graphql" => {
            let query = payload_string(&payload, "query")?;
            let variables = payload
                .get("variables")
                .filter(|value| !value.is_null())
                .cloned()
                .unwrap_or_else(empty_object);
            leetcode::service_graphql(
                query,
                variables,
                optional_string(&payload, "endpoint"),
            )
        }
        "leetcode_rest" => {
            let pathname = payload_string(&payload, "pathname")?;
            let method = payload_string(&payload, "method")?;
            let body = payload
                .get("body")
                .filter(|value| !value.is_null())
                .cloned();
            leetcode::service_rest(pathname, method, body)
        }
        "nowcoder_account" => serde_json::to_value(nowcoder::service_account()?)
            .map_err(|error| format!("序列化牛客账号失败：{error}")),
        "nowcoder_restore_session" => serde_json::to_value(nowcoder::service_restore_session()?)
            .map_err(|error| format!("序列化牛客账号失败：{error}")),
        "nowcoder_logout" => {
            let account = nowcoder::service_logout()?;
            clear_login_webview("nowcoder");
            serde_json::to_value(account)
                .map_err(|error| format!("序列化牛客账号失败：{error}"))
        }
        "nowcoder_read" => {
            let resource = payload_string(&payload, "resource")?;
            let params = payload
                .get("params")
                .filter(|value| !value.is_null())
                .cloned()
                .unwrap_or_else(empty_object);
            nowcoder::service_read(resource, params)
        }
        "nowcoder_judge" => {
            let question_id = payload_i64(&payload, "questionId")?;
            let code = payload_string(&payload, "code")?.to_string();
            let language = optional_i64(&payload, "language")?;
            let submit_type = payload_i64(&payload, "submitType")?;
            let self_input = optional_string(&payload, "selfInput").map(str::to_string);
            let self_output = optional_string(&payload, "selfOutput").map(str::to_string);
            nowcoder::service_judge(
                question_id,
                code,
                language,
                submit_type,
                self_input,
                self_output,
            )
        }
        "nowcoder_set_favorite" => {
            let question_id = payload_i64(&payload, "questionId")?;
            let follow = payload
                .get("follow")
                .and_then(Value::as_bool)
                .ok_or_else(|| "缺少有效参数 follow。".to_string())?;
            nowcoder::service_set_favorite(question_id, follow)
        }
        _ => Err("不支持的本机认证能力。".into()),
    }
}

fn header_value<'a>(request: &'a Request, name: &str) -> Option<&'a str> {
    request
        .headers()
        .iter()
        .find(|header| header.field.as_str().as_str().eq_ignore_ascii_case(name))
        .map(|header| header.value.as_str())
}

fn respond_json(request: Request, status: u16, payload: Value) {
    let body = match serde_json::to_vec(&payload) {
        Ok(body) => body,
        Err(_) => br#"{"ok":false,"error":"serialization_failed"}"#.to_vec(),
    };
    let mut response = Response::from_data(body).with_status_code(StatusCode(status));
    for (name, value) in [
        ("content-type", "application/json; charset=utf-8"),
        ("cache-control", "no-store"),
        ("x-content-type-options", "nosniff"),
        ("connection", "close"),
    ] {
        if let Ok(header) = Header::from_bytes(name.as_bytes(), value.as_bytes()) {
            response = response.with_header(header);
        }
    }
    let _ = request.respond(response);
}

fn handle_request(mut request: Request, expected_token: &str, expected_host: &str) {
    if request.method() != &Method::Post {
        respond_json(request, 405, json!({ "ok": false, "error": "只支持 POST。" }));
        return;
    }
    if request.url() != "/v1/action" {
        respond_json(request, 404, json!({ "ok": false, "error": "接口不存在。" }));
        return;
    }
    if header_value(&request, "origin").is_some() {
        respond_json(request, 403, json!({ "ok": false, "error": "拒绝浏览器来源。" }));
        return;
    }
    if header_value(&request, "host") != Some(expected_host) {
        respond_json(request, 403, json!({ "ok": false, "error": "Host 校验失败。" }));
        return;
    }
    let provided = header_value(&request, "x-focuscode-service-token").unwrap_or("");
    if !constant_time_eq(provided.as_bytes(), expected_token.as_bytes()) {
        respond_json(request, 401, json!({ "ok": false, "error": "服务令牌无效。" }));
        return;
    }
    let mut body = Vec::new();
    if request
        .as_reader()
        .take((MAX_BODY_BYTES + 1) as u64)
        .read_to_end(&mut body)
        .is_err()
    {
        respond_json(request, 400, json!({ "ok": false, "error": "读取请求失败。" }));
        return;
    }
    if body.len() > MAX_BODY_BYTES {
        respond_json(request, 413, json!({ "ok": false, "error": "请求体过大。" }));
        return;
    }
    let envelope: ActionEnvelope = match serde_json::from_slice(&body) {
        Ok(envelope) => envelope,
        Err(_) => {
            respond_json(request, 400, json!({ "ok": false, "error": "请求格式无效。" }));
            return;
        }
    };
    match dispatch(&envelope.action, envelope.payload) {
        Ok(data) => respond_json(request, 200, json!({ "ok": true, "data": data })),
        Err(error) => respond_json(request, 200, json!({ "ok": false, "error": error })),
    }
}

pub fn start_local_service(app: &AppHandle) -> Result<(), String> {
    let port = service_port()?;
    let server = Server::http(("127.0.0.1", port))
        .map_err(|error| format!("无法启动本机认证服务：{error}"))?;
    let _ = APP_HANDLE.set(app.clone());
    let token = generate_token();
    let token_path = service_token_path(app)?;
    write_secret_file(&token_path, &token)?;
    let expected_host = format!("127.0.0.1:{port}");
    spawn_server(server, token, expected_host)
}

fn spawn_server(server: Server, token: String, expected_host: String) -> Result<(), String> {
    std::thread::Builder::new()
        .name("focuscode-auth-service".into())
        .spawn(move || {
            for request in server.incoming_requests() {
                let token = token.clone();
                let expected_host = expected_host.clone();
                let _ = std::thread::Builder::new()
                    .name("focuscode-auth-request".into())
                    .spawn(move || handle_request(request, &token, &expected_host));
            }
        })
        .map_err(|error| format!("无法启动认证服务线程：{error}"))?;
    Ok(())
}

pub fn migrate_legacy_from_current_dir() {
    let path = PathBuf::from(".focuscode.local.json");
    let _ = leetcode::migrate_legacy_file(&path);
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::TcpStream;

    #[test]
    fn token_is_long_and_random() {
        let first = generate_token();
        let second = generate_token();
        assert_eq!(first.len(), 64);
        assert_eq!(second.len(), 64);
        assert_ne!(first, second);
    }

    #[test]
    fn constant_time_comparison_rejects_mismatches() {
        assert!(constant_time_eq(b"secret-token", b"secret-token"));
        assert!(!constant_time_eq(b"secret-token", b"secret-tokeN"));
        assert!(!constant_time_eq(b"short", b"longer"));
    }

    #[test]
    fn unknown_capability_is_rejected() {
        assert!(dispatch("shell", json!({})).is_err());
    }

    #[test]
    fn secret_file_is_written_with_owner_only_permissions() {
        let directory = env::temp_dir().join(format!(
            "focuscode-auth-test-{}-{}",
            std::process::id(),
            generate_token()
        ));
        let path = directory.join("token");
        write_secret_file(&path, "test-token").expect("write token");
        assert_eq!(fs::read_to_string(&path).unwrap(), "test-token");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(fs::metadata(&path).unwrap().permissions().mode() & 0o777, 0o600);
        }
        let _ = fs::remove_dir_all(directory);
    }

    #[test]
    fn http_service_enforces_host_token_origin_and_capability() {
        let server = Server::http(("127.0.0.1", 0)).expect("bind service");
        let address = server
            .server_addr()
            .to_ip()
            .expect("loopback socket address");
        let port = address.port();
        let token = generate_token();
        let expected_host = format!("127.0.0.1:{port}");
        spawn_server(server, token.clone(), expected_host.clone()).expect("spawn server");

        let request = |headers: &str, body: &str| {
            let mut stream = TcpStream::connect(address).expect("connect service");
            let raw = format!(
                "POST /v1/action HTTP/1.1\r\nHost: {expected_host}\r\n{headers}Content-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            stream.write_all(raw.as_bytes()).expect("write request");
            let mut response = String::new();
            stream.read_to_string(&mut response).expect("read response");
            response
        };

        let unauthorized = request("", r#"{"action":"leetcode_account"}"#);
        assert!(unauthorized.starts_with("HTTP/1.1 401"));
        let browser = request(
            &format!(
                "x-focuscode-service-token: {token}\r\nOrigin: http://localhost:5173\r\n"
            ),
            r#"{"action":"leetcode_account"}"#,
        );
        assert!(browser.starts_with("HTTP/1.1 403"));
        let unknown = request(
            &format!("x-focuscode-service-token: {token}\r\n"),
            r#"{"action":"arbitrary_proxy","payload":{}}"#,
        );
        assert!(unknown.starts_with("HTTP/1.1 200"));
        assert!(unknown.contains("不支持的本机认证能力"));
    }
}
