use crate::credentials::{self, CredentialError, KeychainAccess};
use reqwest::blocking::Client;
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::webview::Cookie;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};

const BASE_URL: &str = "https://leetcode.cn";
const GRAPHQL_URL: &str = "https://leetcode.cn/graphql/";
const GRAPHQL_NOJ_URL: &str = "https://leetcode.cn/graphql/noj-go/";
const LOGIN_URL: &str = "https://leetcode.cn/accounts/login/";
const LOGIN_WINDOW_LABEL: &str = "leetcode-login";
const KEYRING_SERVICE: &str = "com.focuscode.desktop.leetcode";
const KEYRING_USER: &str = "session";
const USER_STATUS_QUERY: &str =
    "query userStatus { userStatus { isSignedIn username userSlug avatar isPremium } }";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AccountProfile {
    username: String,
    avatar: Option<String>,
    user_slug: Option<String>,
    is_premium: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredSession {
    session: String,
    csrf: String,
    #[serde(default)]
    profile: Option<AccountProfile>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LeetCodeAccount {
    connected: bool,
    username: Option<String>,
    avatar: Option<String>,
    user_slug: Option<String>,
    is_premium: bool,
    message: Option<String>,
    authorization_required: bool,
}

impl LeetCodeAccount {
    fn disconnected(message: Option<String>) -> Self {
        Self {
            connected: false,
            username: None,
            avatar: None,
            user_slug: None,
            is_premium: false,
            message,
            authorization_required: false,
        }
    }

    fn authorization_required() -> Self {
        Self {
            authorization_required: true,
            ..Self::disconnected(Some(
                "系统需要确认访问已保存的 LeetCode 登录凭据，请点击“恢复登录”。".into(),
            ))
        }
    }

    fn connected(profile: AccountProfile, message: Option<String>) -> Self {
        Self {
            connected: true,
            username: Some(profile.username),
            avatar: profile.avatar,
            user_slug: profile.user_slug,
            is_premium: profile.is_premium,
            message,
            authorization_required: false,
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LeetCodeLoginState {
    account: LeetCodeAccount,
    window_open: bool,
}

enum AuthCheck {
    SignedIn(AccountProfile),
    SignedOut,
    Unavailable(String),
}

#[derive(Debug, Clone)]
enum SessionCache {
    Empty,
    Session(StoredSession),
    AuthorizationRequired,
}

enum SessionLoad {
    Empty,
    Session(StoredSession),
    AuthorizationRequired,
}

fn session_cache() -> &'static Mutex<Option<SessionCache>> {
    static SESSION_CACHE: OnceLock<Mutex<Option<SessionCache>>> = OnceLock::new();
    SESSION_CACHE.get_or_init(|| Mutex::new(None))
}

fn lock_session_cache() -> Result<std::sync::MutexGuard<'static, Option<SessionCache>>, String> {
    session_cache()
        .lock()
        .map_err(|_| "读取 LeetCode 凭据缓存失败。".to_string())
}

fn operation_lock() -> Result<std::sync::MutexGuard<'static, ()>, String> {
    static OPERATION_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    OPERATION_LOCK
        .get_or_init(|| Mutex::new(()))
        .lock()
        .map_err(|_| "LeetCode 认证服务忙，请稍后重试。".to_string())
}

fn load_session(access: KeychainAccess) -> Result<SessionLoad, String> {
    let mut cache = lock_session_cache()?;
    if access == KeychainAccess::Background {
        if let Some(cached) = cache.as_ref() {
            return Ok(match cached {
                SessionCache::Empty => SessionLoad::Empty,
                SessionCache::Session(session) => SessionLoad::Session(session.clone()),
                SessionCache::AuthorizationRequired => SessionLoad::AuthorizationRequired,
            });
        }
    }
    let loaded = match credentials::read(KEYRING_SERVICE, KEYRING_USER, access) {
        Ok(Some(raw)) => match serde_json::from_str::<StoredSession>(&raw) {
            Ok(session) if !session.session.is_empty() && !session.csrf.is_empty() => {
                SessionLoad::Session(session)
            }
            _ => {
                let _ = credentials::delete(KEYRING_SERVICE, KEYRING_USER, access);
                SessionLoad::Empty
            }
        },
        Ok(None) => SessionLoad::Empty,
        Err(CredentialError::AuthorizationRequired) => {
            *cache = Some(SessionCache::AuthorizationRequired);
            return Ok(SessionLoad::AuthorizationRequired);
        }
        Err(error) => return Err(format!("读取 LeetCode 登录凭据失败：{error}")),
    };
    *cache = Some(match &loaded {
        SessionLoad::Empty => SessionCache::Empty,
        SessionLoad::Session(session) => SessionCache::Session(session.clone()),
        SessionLoad::AuthorizationRequired => SessionCache::AuthorizationRequired,
    });
    Ok(loaded)
}

fn save_session(session: &StoredSession, access: KeychainAccess) -> Result<(), String> {
    let raw = serde_json::to_string(session)
        .map_err(|error| format!("序列化 LeetCode 登录凭据失败：{error}"))?;
    credentials::write(KEYRING_SERVICE, KEYRING_USER, &raw, access)
        .map_err(|error| format!("保存 LeetCode 登录凭据失败：{error}"))?;
    *lock_session_cache()? = Some(SessionCache::Session(session.clone()));
    Ok(())
}

fn delete_session(access: KeychainAccess) -> Result<(), String> {
    credentials::delete(KEYRING_SERVICE, KEYRING_USER, access)
        .map_err(|error| format!("清除 LeetCode 登录凭据失败：{error}"))?;
    *lock_session_cache()? = Some(SessionCache::Empty);
    Ok(())
}

fn http_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(12))
        .user_agent("FocusCode/0.6 (personal study client)")
        .build()
        .map_err(|error| format!("初始化网络客户端失败：{error}"))
}

fn brief(text: &str) -> String {
    let compact = text.split_whitespace().collect::<Vec<_>>().join(" ");
    compact.chars().take(180).collect()
}

fn auth_headers(
    request: reqwest::blocking::RequestBuilder,
    session: &StoredSession,
    referer: &str,
) -> reqwest::blocking::RequestBuilder {
    request
        .header("accept", "application/json")
        .header(
            "cookie",
            format!(
                "csrftoken={}; LEETCODE_SESSION={}",
                session.csrf, session.session
            ),
        )
        .header("origin", BASE_URL)
        .header("referer", referer)
        .header("x-csrftoken", &session.csrf)
        .header("x-requested-with", "XMLHttpRequest")
}

fn check_session(session: &StoredSession) -> AuthCheck {
    let client = match http_client() {
        Ok(client) => client,
        Err(error) => return AuthCheck::Unavailable(error),
    };
    let response = auth_headers(
        client
            .post(GRAPHQL_URL)
            .header("content-type", "application/json"),
        session,
        &format!("{BASE_URL}/"),
    )
    .json(&json!({
        "query": USER_STATUS_QUERY,
        "variables": {},
    }))
    .send();
    let response = match response {
        Ok(response) => response,
        Err(error) => return AuthCheck::Unavailable(format!("连接 LeetCode 失败：{error}")),
    };
    let status = response.status();
    let raw = match response.text() {
        Ok(raw) => raw,
        Err(error) => return AuthCheck::Unavailable(format!("读取 LeetCode 响应失败：{error}")),
    };
    if matches!(status.as_u16(), 401 | 403) {
        return AuthCheck::SignedOut;
    }
    if !status.is_success() {
        return AuthCheck::Unavailable(format!(
            "LeetCode HTTP {}：{}",
            status.as_u16(),
            brief(&raw)
        ));
    }
    let payload: Value = match serde_json::from_str(&raw) {
        Ok(payload) => payload,
        Err(_) => return AuthCheck::Unavailable("LeetCode 返回内容无法解析。".into()),
    };
    if let Some(errors) = payload.get("errors").and_then(Value::as_array) {
        if !errors.is_empty() {
            let message = errors
                .iter()
                .filter_map(|error| error.get("message").and_then(Value::as_str))
                .collect::<Vec<_>>()
                .join("; ");
            return AuthCheck::Unavailable(format!("LeetCode 返回错误：{message}"));
        }
    }
    let user = match payload.pointer("/data/userStatus") {
        Some(user) => user,
        None => return AuthCheck::Unavailable("LeetCode 未返回账号信息。".into()),
    };
    if user.get("isSignedIn").and_then(Value::as_bool) != Some(true) {
        return AuthCheck::SignedOut;
    }
    let user_slug = user
        .get("userSlug")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .map(str::to_string);
    let username = user
        .get("username")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .or_else(|| user_slug.clone())
        .unwrap_or_else(|| "LeetCode 用户".into());
    let avatar = user
        .get("avatar")
        .and_then(Value::as_str)
        .filter(|value| !value.is_empty())
        .map(str::to_string);
    AuthCheck::SignedIn(AccountProfile {
        username,
        avatar,
        user_slug,
        is_premium: user
            .get("isPremium")
            .and_then(Value::as_bool)
            .unwrap_or(false),
    })
}

fn load_account(access: KeychainAccess) -> Result<LeetCodeAccount, String> {
    let mut session = match load_session(access)? {
        SessionLoad::Session(session) => session,
        SessionLoad::Empty => return Ok(LeetCodeAccount::disconnected(None)),
        SessionLoad::AuthorizationRequired => return Ok(LeetCodeAccount::authorization_required()),
    };
    match check_session(&session) {
        AuthCheck::SignedIn(profile) => {
            if session.profile.as_ref() != Some(&profile) {
                session.profile = Some(profile.clone());
                let _ = save_session(&session, access);
            }
            Ok(LeetCodeAccount::connected(profile, None))
        }
        AuthCheck::SignedOut => {
            let _ = delete_session(access);
            Ok(LeetCodeAccount::disconnected(Some(
                "LeetCode 登录已过期，请重新登录。".into(),
            )))
        }
        AuthCheck::Unavailable(error) => {
            if let Some(profile) = session.profile {
                Ok(LeetCodeAccount::connected(
                    profile,
                    Some(format!("暂时无法校验登录状态：{error}")),
                ))
            } else {
                Ok(LeetCodeAccount::disconnected(Some(error)))
            }
        }
    }
}

fn cached_account() -> LeetCodeAccount {
    let cached = lock_session_cache()
        .ok()
        .and_then(|cache| match cache.as_ref() {
            Some(SessionCache::Session(session)) => Some(SessionCache::Session(session.clone())),
            Some(SessionCache::AuthorizationRequired) => Some(SessionCache::AuthorizationRequired),
            _ => None,
        });
    match cached {
        Some(SessionCache::Session(session)) => match session.profile {
            Some(profile) => LeetCodeAccount::connected(profile, None),
            None => LeetCodeAccount::disconnected(None),
        },
        Some(SessionCache::AuthorizationRequired) => LeetCodeAccount::authorization_required(),
        _ => LeetCodeAccount::disconnected(None),
    }
}

fn parse_leetcode_cookie(raw: &str) -> Result<(String, String), String> {
    if raw.len() > 16_384 {
        return Err("Cookie 长度超出限制。".into());
    }
    let mut session = None;
    let mut csrf = None;
    for part in raw.split(|character| character == ';' || character == '\n') {
        let trimmed = part.trim();
        let Some((name, value)) = trimmed.split_once('=') else {
            continue;
        };
        match name.trim() {
            "LEETCODE_SESSION" if !value.trim().is_empty() => {
                session = Some(value.trim().to_string());
            }
            "csrftoken" if !value.trim().is_empty() => {
                csrf = Some(value.trim().to_string());
            }
            _ => {}
        }
    }
    match (session, csrf) {
        (Some(session), Some(csrf)) => Ok((session, csrf)),
        _ => Err("Cookie 必须同时包含 csrftoken 和 LEETCODE_SESSION。".into()),
    }
}

pub fn service_account() -> Result<LeetCodeAccount, String> {
    let _guard = operation_lock()?;
    load_account(KeychainAccess::Background)
}

pub fn service_restore_session() -> Result<LeetCodeAccount, String> {
    let _guard = operation_lock()?;
    load_account(KeychainAccess::Interactive)
}

fn import_cookie(raw: &str, access: KeychainAccess) -> Result<LeetCodeAccount, String> {
    let _guard = operation_lock()?;
    let (session, csrf) = parse_leetcode_cookie(raw)?;
    let candidate = StoredSession {
        session: session.clone(),
        csrf: csrf.clone(),
        profile: None,
    };
    match check_session(&candidate) {
        AuthCheck::SignedIn(profile) => {
            let stored = StoredSession {
                session,
                csrf,
                profile: Some(profile.clone()),
            };
            save_session(&stored, access)?;
            Ok(LeetCodeAccount::connected(profile, None))
        }
        AuthCheck::SignedOut => Err("LeetCode 会话未登录或已过期。".into()),
        AuthCheck::Unavailable(error) => Err(error),
    }
}

pub fn service_import_cookie(raw: &str) -> Result<LeetCodeAccount, String> {
    import_cookie(raw, KeychainAccess::Interactive)
}

pub fn service_logout() -> Result<LeetCodeAccount, String> {
    let _guard = operation_lock()?;
    delete_session(KeychainAccess::Interactive)?;
    Ok(LeetCodeAccount::disconnected(None))
}

pub fn service_graphql(
    query: &str,
    variables: Value,
    endpoint: Option<&str>,
) -> Result<Value, String> {
    let _guard = operation_lock()?;
    if query.len() > 200_000 {
        return Err("LeetCode 查询内容过长。".into());
    }
    if !variables.is_object() {
        return Err("LeetCode GraphQL 变量必须是对象。".into());
    }
    let session = match load_session(KeychainAccess::Background)? {
        SessionLoad::Session(session) => Some(session),
        SessionLoad::AuthorizationRequired => {
            return Err("请先恢复已保存的 LeetCode 登录凭据。".into())
        }
        SessionLoad::Empty => None,
    };
    graphql_request(session.as_ref(), query, variables, endpoint)
}

fn rest_path_allowed(pathname: &str, method: &str) -> bool {
    if !pathname.starts_with('/')
        || pathname.starts_with("//")
        || pathname.contains("://")
        || pathname.contains('@')
        || pathname.contains('?')
        || pathname.contains('#')
        || pathname.contains("..")
    {
        return false;
    }
    match method.to_ascii_uppercase().as_str() {
        "GET" => pathname
            .strip_prefix("/submissions/detail/")
            .and_then(|value| value.strip_suffix("/check/"))
            .map(|id| {
                !id.is_empty()
                    && id.len() <= 80
                    && id.chars().all(|character| {
                        character.is_ascii_alphanumeric()
                            || character == '-'
                            || character == '_'
                    })
            })
            .unwrap_or(false),
        "POST" => pathname
            .strip_prefix("/problems/")
            .and_then(|value| value.split_once('/'))
            .map(|(slug, action)| {
                !slug.is_empty()
                    && slug.len() <= 120
                    && slug.chars().all(|character| {
                        character.is_ascii_lowercase()
                            || character.is_ascii_digit()
                            || character == '-'
                    })
                    && matches!(action, "interpret_solution/" | "submit/")
            })
            .unwrap_or(false),
        _ => false,
    }
}

pub fn service_rest(
    pathname: &str,
    method: &str,
    body: Option<Value>,
) -> Result<Value, String> {
    let _guard = operation_lock()?;
    if !rest_path_allowed(pathname, method) {
        return Err("该 LeetCode 请求能力不在白名单内。".into());
    }
    let session = match load_session(KeychainAccess::Background)? {
        SessionLoad::Session(session) => session,
        SessionLoad::AuthorizationRequired => {
            return Err("请先恢复已保存的 LeetCode 登录凭据。".into())
        }
        SessionLoad::Empty => return Err("尚未登录 LeetCode。".to_string()),
    };
    rest_request(&session, pathname, method, body)
}

pub fn migrate_legacy_file(path: &Path) -> Result<bool, String> {
    let raw = match fs::read_to_string(path) {
        Ok(raw) => raw,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(format!("读取旧版 LeetCode 凭据失败：{error}")),
    };
    let parsed: Value =
        serde_json::from_str(&raw).map_err(|_| "旧版 LeetCode 凭据文件格式无效。".to_string())?;
    let credential = parsed.get("credential").unwrap_or(&parsed);
    let session = credential
        .get("session")
        .and_then(Value::as_str)
        .unwrap_or("");
    let csrf = credential
        .get("csrf")
        .and_then(Value::as_str)
        .unwrap_or("");
    if session.is_empty() || csrf.is_empty() {
        return Err("旧版 LeetCode 凭据文件缺少会话字段。".into());
    }
    let cookie = format!("csrftoken={csrf}; LEETCODE_SESSION={session}");
    import_cookie(&cookie, KeychainAccess::Background)?;
    match fs::remove_file(path) {
        Ok(()) => {}
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(error) => return Err(format!("删除已迁移的旧版凭据文件失败：{error}")),
    }
    Ok(true)
}

fn join_error(error: impl std::fmt::Display) -> String {
    format!("后台任务执行失败：{error}")
}

fn login_probe() -> &'static Mutex<Option<String>> {
    static LOGIN_PROBE: OnceLock<Mutex<Option<String>>> = OnceLock::new();
    LOGIN_PROBE.get_or_init(|| Mutex::new(None))
}

fn reset_login_probe() {
    if let Ok(mut probe) = login_probe().lock() {
        *probe = None;
    }
}

fn login_probe_matches(fingerprint: &str) -> bool {
    login_probe()
        .lock()
        .map(|probe| probe.as_deref() == Some(fingerprint))
        .unwrap_or(false)
}

fn set_login_probe(fingerprint: String) {
    if let Ok(mut probe) = login_probe().lock() {
        *probe = Some(fingerprint);
    }
}

fn is_leetcode_host(host: &str) -> bool {
    let host = host.trim_start_matches('.').to_ascii_lowercase();
    host == "leetcode.cn"
        || host.ends_with(".leetcode.cn")
        || host == "leetcode.com"
        || host.ends_with(".leetcode.com")
}

fn is_leetcode_url(url: &Url) -> bool {
    if url.scheme() == "about" && url.path() == "blank" {
        return true;
    }
    matches!(url.scheme(), "http" | "https")
        && url.host_str().map(is_leetcode_host).unwrap_or(false)
}

fn login_url() -> Result<Url, String> {
    Url::parse(LOGIN_URL).map_err(|error| format!("无法解析 LeetCode 登录地址：{error}"))
}

fn webview_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|error| format!("无法定位应用本地数据目录：{error}"))?
        .join("leetcode-webview");
    fs::create_dir_all(&dir).map_err(|error| format!("无法创建登录数据目录：{error}"))?;
    Ok(dir)
}

fn leetcode_cookie(cookie: &Cookie<'_>) -> bool {
    cookie.domain().map(is_leetcode_host).unwrap_or(false)
}

fn build_login_window(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    WebviewWindowBuilder::new(app, LOGIN_WINDOW_LABEL, WebviewUrl::External(login_url()?))
        .title("登录 LeetCode · 完成后自动返回 FocusCode")
        .inner_size(520.0, 760.0)
        .min_inner_size(420.0, 600.0)
        .center()
        .focused(true)
        .resizable(true)
        .data_directory(webview_data_dir(app)?)
        .enable_clipboard_access()
        .zoom_hotkeys_enabled(true)
        .on_navigation(is_leetcode_url)
        .build()
        .map_err(|error| format!("无法打开 LeetCode 登录窗口：{error}"))
}

#[tauri::command]
pub async fn leetcode_account() -> Result<LeetCodeAccount, String> {
    tauri::async_runtime::spawn_blocking(service_account)
        .await
        .map_err(join_error)?
}

#[tauri::command]
pub async fn leetcode_restore_session() -> Result<LeetCodeAccount, String> {
    tauri::async_runtime::spawn_blocking(service_restore_session)
        .await
        .map_err(join_error)?
}

#[tauri::command]
pub async fn leetcode_begin_login(app: AppHandle) -> Result<(), String> {
    reset_login_probe();
    if let Some(window) = app.get_webview_window(LOGIN_WINDOW_LABEL) {
        let _ = window.show();
        let _ = window.set_focus();
        return Ok(());
    }
    build_login_window(&app)?;
    Ok(())
}

#[tauri::command]
pub async fn leetcode_login_state(app: AppHandle) -> Result<LeetCodeLoginState, String> {
    let Some(window) = app.get_webview_window(LOGIN_WINDOW_LABEL) else {
        let account =
            tauri::async_runtime::spawn_blocking(|| load_account(KeychainAccess::Background))
                .await
                .map_err(join_error)??;
        return Ok(LeetCodeLoginState {
            account,
            window_open: false,
        });
    };

    let cookie_window = window.clone();
    let cookie_url = Url::parse(&format!("{BASE_URL}/"))
        .map_err(|error| format!("无法解析 LeetCode 地址：{error}"))?;
    let cookies =
        tauri::async_runtime::spawn_blocking(move || cookie_window.cookies_for_url(cookie_url))
            .await
            .map_err(join_error)?
            .unwrap_or_default();

    let mut session_value = String::new();
    let mut csrf_value = String::new();
    for cookie in &cookies {
        if !leetcode_cookie(cookie) {
            continue;
        }
        match cookie.name() {
            "LEETCODE_SESSION" => session_value = cookie.value().to_string(),
            "csrftoken" => csrf_value = cookie.value().to_string(),
            _ => {}
        }
    }
    if session_value.is_empty() || csrf_value.is_empty() {
        return Ok(LeetCodeLoginState {
            account: cached_account(),
            window_open: true,
        });
    }

    let fingerprint = format!("{session_value}:{csrf_value}");
    if login_probe_matches(&fingerprint) {
        return Ok(LeetCodeLoginState {
            account: cached_account(),
            window_open: true,
        });
    }

    let candidate = StoredSession {
        session: session_value.clone(),
        csrf: csrf_value.clone(),
        profile: None,
    };
    let check = tauri::async_runtime::spawn_blocking(move || check_session(&candidate))
        .await
        .map_err(join_error)?;
    match check {
        AuthCheck::SignedIn(profile) => {
            let stored = StoredSession {
                session: session_value,
                csrf: csrf_value,
                profile: Some(profile.clone()),
            };
            tauri::async_runtime::spawn_blocking(move || {
                let _guard = operation_lock()?;
                save_session(&stored, KeychainAccess::Interactive)
            })
            .await
            .map_err(join_error)??;
            reset_login_probe();
            let _ = window.close();
            Ok(LeetCodeLoginState {
                account: LeetCodeAccount::connected(profile, None),
                window_open: false,
            })
        }
        AuthCheck::SignedOut => {
            set_login_probe(fingerprint);
            Ok(LeetCodeLoginState {
                account: cached_account(),
                window_open: true,
            })
        }
        AuthCheck::Unavailable(error) => Ok(LeetCodeLoginState {
            account: LeetCodeAccount::disconnected(Some(error)),
            window_open: true,
        }),
    }
}

#[tauri::command]
pub async fn leetcode_cancel_login(app: AppHandle) -> Result<(), String> {
    reset_login_probe();
    if let Some(window) = app.get_webview_window(LOGIN_WINDOW_LABEL) {
        window
            .close()
            .map_err(|error| format!("无法关闭 LeetCode 登录窗口：{error}"))?;
    }
    Ok(())
}

pub(crate) async fn clear_login_webview_cookies(app: &AppHandle) -> Result<(), String> {
    let window = match app.get_webview_window(LOGIN_WINDOW_LABEL) {
        Some(window) => window,
        None => {
            WebviewWindowBuilder::new(app, LOGIN_WINDOW_LABEL, WebviewUrl::External(login_url()?))
                .title("LeetCode 登录")
                .inner_size(1.0, 1.0)
                .visible(false)
                .skip_taskbar(true)
                .data_directory(webview_data_dir(app)?)
                .on_navigation(is_leetcode_url)
                .build()
                .map_err(|error| format!("无法清理 LeetCode 登录窗口：{error}"))?
        }
    };

    tauri::async_runtime::spawn_blocking(move || {
        for _ in 0..28 {
            let cookies = window.cookies().unwrap_or_default();
            let targets = cookies
                .into_iter()
                .filter(leetcode_cookie)
                .collect::<Vec<_>>();
            if !targets.is_empty() {
                for cookie in targets {
                    let _ = window.delete_cookie(cookie);
                }
                break;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        let _ = window.close();
    })
    .await
    .map_err(join_error)?;
    Ok(())
}

#[tauri::command]
pub async fn leetcode_logout(app: AppHandle) -> Result<LeetCodeAccount, String> {
    reset_login_probe();
    tauri::async_runtime::spawn_blocking(service_logout)
        .await
        .map_err(join_error)??;
    let _ = clear_login_webview_cookies(&app).await;
    Ok(LeetCodeAccount::disconnected(None))
}

fn graphql_url(endpoint: Option<&str>) -> Result<&'static str, String> {
    match endpoint {
        None | Some("main") => Ok(GRAPHQL_URL),
        Some("noj-go") => Ok(GRAPHQL_NOJ_URL),
        Some(other) => Err(format!("不支持的 LeetCode 接口：{other}")),
    }
}

fn graphql_request(
    session: Option<&StoredSession>,
    query: &str,
    variables: Value,
    endpoint: Option<&str>,
) -> Result<Value, String> {
    let client = http_client()?;
    let url = graphql_url(endpoint)?;
    let builder = client.post(url).header("content-type", "application/json");
    let request = match session {
        Some(session) => auth_headers(builder, session, &format!("{BASE_URL}/")),
        None => builder
            .header("accept", "application/json")
            .header("origin", BASE_URL)
            .header("referer", format!("{BASE_URL}/"))
            .header("x-requested-with", "XMLHttpRequest"),
    };
    let response = request
        .json(&json!({
            "query": query,
            "variables": variables,
        }))
        .send()
        .map_err(|error| format!("连接 LeetCode 失败：{error}"))?;
    let status = response.status();
    let raw = response
        .text()
        .map_err(|error| format!("读取 LeetCode 响应失败：{error}"))?;
    if session.is_some() && matches!(status.as_u16(), 401 | 403) {
        return Err("LeetCode 登录已过期，请在设置中重新登录。".into());
    }
    if !status.is_success() {
        return Err(format!(
            "LeetCode HTTP {}：{}",
            status.as_u16(),
            brief(&raw)
        ));
    }
    serde_json::from_str(&raw).map_err(|_| "LeetCode 返回不是 JSON，请求可能被拦截。".into())
}

fn rest_request(
    session: &StoredSession,
    pathname: &str,
    method: &str,
    body: Option<Value>,
) -> Result<Value, String> {
    if !pathname.starts_with('/')
        || pathname.starts_with("//")
        || pathname.contains("://")
        || pathname.contains('@')
    {
        return Err("无效的 LeetCode 请求路径。".into());
    }
    let url = Url::parse(&format!("{BASE_URL}{pathname}"))
        .map_err(|error| format!("无法解析 LeetCode 请求地址：{error}"))?;
    if url.host_str() != Some("leetcode.cn") || url.scheme() != "https" {
        return Err("只允许访问 leetcode.cn。".into());
    }
    let method = match method.to_ascii_uppercase().as_str() {
        "GET" => Method::GET,
        "POST" => Method::POST,
        _ => return Err("只支持 GET 与 POST 请求。".into()),
    };
    let client = http_client()?;
    let mut request = auth_headers(
        client.request(method.clone(), url),
        session,
        &format!("{BASE_URL}{pathname}"),
    );
    if method == Method::POST {
        request = request
            .header("content-type", "application/json")
            .json(&body.unwrap_or_else(|| json!({})));
    }
    let response = request
        .send()
        .map_err(|error| format!("连接 LeetCode 失败：{error}"))?;
    let status = response.status();
    let raw = response
        .text()
        .map_err(|error| format!("读取 LeetCode 响应失败：{error}"))?;
    if matches!(status.as_u16(), 401 | 403) {
        return Err("LeetCode 登录已过期，请在设置中重新登录。".into());
    }
    if !status.is_success() {
        return Err(format!(
            "LeetCode HTTP {}：{}",
            status.as_u16(),
            brief(&raw)
        ));
    }
    serde_json::from_str(&raw)
        .map_err(|_| "LeetCode 返回不是 JSON，会话可能已过期或被拦截。".into())
}

#[tauri::command]
pub async fn leetcode_graphql(
    query: String,
    variables: Option<Value>,
    endpoint: Option<String>,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        service_graphql(
            &query,
            variables.unwrap_or_else(|| json!({})),
            endpoint.as_deref(),
        )
    })
    .await
    .map_err(join_error)?
}

#[tauri::command]
pub async fn leetcode_rest(
    pathname: String,
    method: String,
    body: Option<Value>,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || service_rest(&pathname, &method, body))
        .await
        .map_err(join_error)?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_leetcode_cookie_pairs_in_any_supported_format() {
        assert_eq!(
            parse_leetcode_cookie(
                "foo=1; csrftoken=csrf-value; LEETCODE_SESSION=session-value"
            )
            .unwrap(),
            ("session-value".into(), "csrf-value".into())
        );
        assert_eq!(
            parse_leetcode_cookie("csrftoken=csrf-value\nLEETCODE_SESSION=session-value")
                .unwrap(),
            ("session-value".into(), "csrf-value".into())
        );
        assert!(parse_leetcode_cookie("LEETCODE_SESSION=session-only").is_err());
    }

    #[test]
    fn rest_whitelist_only_allows_existing_platform_capabilities() {
        assert!(rest_path_allowed(
            "/submissions/detail/123_abc/check/",
            "GET"
        ));
        assert!(rest_path_allowed("/problems/two-sum/submit/", "POST"));
        assert!(rest_path_allowed(
            "/problems/two-sum/interpret_solution/",
            "POST"
        ));
        assert!(!rest_path_allowed(
            "/submissions/detail/123_abc/check/",
            "POST"
        ));
        assert!(!rest_path_allowed("https://example.com/graphql/", "GET"));
        assert!(!rest_path_allowed("//example.com/path", "GET"));
        assert!(!rest_path_allowed("/problems/../submit/", "POST"));
        assert!(!rest_path_allowed("/problems/two-sum/submit/extra", "POST"));
        assert!(!rest_path_allowed("/api/user/delete/", "POST"));
        assert!(!rest_path_allowed(
            "/submissions/detail/123?redirect=https://example.com/check/",
            "GET"
        ));
    }
}
