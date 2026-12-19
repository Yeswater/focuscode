use crate::credentials::{self, CredentialError, KeychainAccess};
use reqwest::blocking::Client;
use reqwest::header::{HeaderMap, SET_COOKIE};
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::HashSet;
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tauri::webview::Cookie;
use tauri::{AppHandle, Manager, Url, WebviewUrl, WebviewWindowBuilder};

const WWW_URL: &str = "https://www.nowcoder.com";
const GATEWAY_URL: &str = "https://gw-c.nowcoder.com";
const VICTORINOX_URL: &str = "https://victorinox.nowcoder.com";
const QUESTION_BANK_URL: &str = "https://questionbank.nowcoder.com";
const LOGIN_URL: &str = "https://www.nowcoder.com/login";
const LOGIN_WINDOW_LABEL: &str = "nowcoder-login";
const KEYRING_SERVICE: &str = "com.focuscode.desktop.nowcoder";
const KEYRING_USER: &str = "session";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AccountProfile {
    username: String,
    avatar: Option<String>,
    user_id: Option<i64>,
    is_member: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
struct StoredCookie {
    name: String,
    value: String,
    domain: String,
    path: String,
    #[serde(default)]
    secure: bool,
    #[serde(default)]
    http_only: bool,
    #[serde(default)]
    expires_at: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct StoredSession {
    cookies: Vec<StoredCookie>,
    #[serde(default)]
    profile: Option<AccountProfile>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NowCoderAccount {
    connected: bool,
    username: Option<String>,
    avatar: Option<String>,
    user_id: Option<i64>,
    is_member: bool,
    message: Option<String>,
    authorization_required: bool,
}

impl NowCoderAccount {
    fn disconnected(message: Option<String>) -> Self {
        Self {
            connected: false,
            username: None,
            avatar: None,
            user_id: None,
            is_member: false,
            message,
            authorization_required: false,
        }
    }

    fn authorization_required() -> Self {
        Self {
            authorization_required: true,
            ..Self::disconnected(Some(
                "系统需要确认访问已保存的牛客登录凭据，请点击“恢复登录”。".into(),
            ))
        }
    }

    fn connected(profile: AccountProfile, message: Option<String>) -> Self {
        Self {
            connected: true,
            username: Some(profile.username),
            avatar: profile.avatar,
            user_id: profile.user_id,
            is_member: profile.is_member,
            message,
            authorization_required: false,
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NowCoderLoginState {
    account: NowCoderAccount,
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

enum RequestBody {
    Empty,
    Json(Value),
    Form(Vec<(String, String)>),
}

struct HttpResponse {
    status: reqwest::StatusCode,
    body: String,
}

fn session_cache() -> &'static Mutex<Option<SessionCache>> {
    static SESSION_CACHE: OnceLock<Mutex<Option<SessionCache>>> = OnceLock::new();
    SESSION_CACHE.get_or_init(|| Mutex::new(None))
}

fn lock_session_cache() -> Result<std::sync::MutexGuard<'static, Option<SessionCache>>, String> {
    session_cache()
        .lock()
        .map_err(|_| "读取牛客登录凭据缓存失败。".to_string())
}

fn operation_lock() -> Result<std::sync::MutexGuard<'static, ()>, String> {
    static OPERATION_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    OPERATION_LOCK
        .get_or_init(|| Mutex::new(()))
        .lock()
        .map_err(|_| "牛客认证服务忙，请稍后重试。".to_string())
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
            Ok(session) if !session.cookies.is_empty() => SessionLoad::Session(session),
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
        Err(error) => return Err(format!("读取牛客登录凭据失败：{error}")),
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
        .map_err(|error| format!("序列化牛客登录凭据失败：{error}"))?;
    credentials::write(KEYRING_SERVICE, KEYRING_USER, &raw, access)
        .map_err(|error| format!("保存牛客登录凭据失败：{error}"))?;
    *lock_session_cache()? = Some(SessionCache::Session(session.clone()));
    Ok(())
}

fn delete_session(access: KeychainAccess) -> Result<(), String> {
    credentials::delete(KEYRING_SERVICE, KEYRING_USER, access)
        .map_err(|error| format!("清除牛客登录凭据失败：{error}"))?;
    *lock_session_cache()? = Some(SessionCache::Empty);
    Ok(())
}

fn join_error(error: impl std::fmt::Display) -> String {
    format!("后台任务执行失败：{error}")
}

fn now_seconds() -> i64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or(0)
}

fn http_client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(20))
        .user_agent("FocusCode/0.6 (personal study client)")
        .build()
        .map_err(|error| format!("初始化网络客户端失败：{error}"))
}

fn brief(text: &str) -> String {
    let compact = text.split_whitespace().collect::<Vec<_>>().join(" ");
    compact.chars().take(220).collect()
}

fn is_nowcoder_host(host: &str) -> bool {
    let host = host.trim_start_matches('.').to_ascii_lowercase();
    host == "nowcoder.com" || host.ends_with(".nowcoder.com")
}

fn normalize_cookie_domain(domain: &str) -> String {
    domain.trim_start_matches('.').trim().to_ascii_lowercase()
}

fn cookie_domain_matches(host: &str, cookie_domain: &str) -> bool {
    let host = host.trim_start_matches('.').to_ascii_lowercase();
    let domain = normalize_cookie_domain(cookie_domain);
    if domain.is_empty() {
        return false;
    }
    host == domain || host.ends_with(&format!(".{domain}"))
}

fn cookie_path_matches(request_path: &str, cookie_path: &str) -> bool {
    let cookie_path = if cookie_path.is_empty() {
        "/"
    } else {
        cookie_path
    };
    if cookie_path == "/" {
        return true;
    }
    if request_path == cookie_path {
        return true;
    }
    request_path.starts_with(cookie_path)
        && (cookie_path.ends_with('/')
            || request_path.as_bytes().get(cookie_path.len()) == Some(&b'/'))
}

fn cookie_header_for_url(cookies: &[StoredCookie], url: &Url) -> Option<String> {
    let host = url.host_str()?;
    let request_path = url.path();
    let secure_request = url.scheme() == "https";
    let now = now_seconds();
    let mut matched = cookies
        .iter()
        .filter(|cookie| {
            if cookie.name.trim().is_empty() {
                return false;
            }
            if cookie.expires_at.map(|value| value <= now).unwrap_or(false) {
                return false;
            }
            if cookie.secure && !secure_request {
                return false;
            }
            cookie_domain_matches(host, &cookie.domain)
                && cookie_path_matches(request_path, &cookie.path)
        })
        .collect::<Vec<_>>();
    matched.sort_by(|left, right| {
        right
            .path
            .len()
            .cmp(&left.path.len())
            .then_with(|| left.name.cmp(&right.name))
    });
    let mut seen = HashSet::new();
    let mut parts = Vec::new();
    for cookie in matched {
        if !seen.insert(cookie.name.as_str()) {
            continue;
        }
        parts.push(format!("{}={}", cookie.name, cookie.value));
    }
    if parts.is_empty() {
        None
    } else {
        Some(parts.join("; "))
    }
}

fn parse_set_cookie(raw: &str, default_host: &str) -> Option<(StoredCookie, bool)> {
    let mut parts = raw.split(';');
    let first = parts.next()?.trim();
    let (name, value) = first.split_once('=')?;
    let name = name.trim();
    if name.is_empty() {
        return None;
    }
    let mut domain = normalize_cookie_domain(default_host);
    let mut path = "/".to_string();
    let mut secure = false;
    let mut http_only = false;
    let mut expires_at = None;
    let mut remove = false;
    for attribute in parts {
        let attribute = attribute.trim();
        if attribute.is_empty() {
            continue;
        }
        let (key, attr_value) = attribute
            .split_once('=')
            .map(|(key, value)| (key.trim(), value.trim()))
            .unwrap_or((attribute, ""));
        match key.to_ascii_lowercase().as_str() {
            "domain" if !attr_value.is_empty() => {
                domain = normalize_cookie_domain(attr_value);
            }
            "path" if attr_value.starts_with('/') => {
                path = attr_value.to_string();
            }
            "max-age" => {
                if let Ok(seconds) = attr_value.parse::<i64>() {
                    if seconds <= 0 {
                        remove = true;
                    } else {
                        expires_at = Some(now_seconds() + seconds);
                    }
                }
            }
            "secure" => secure = true,
            "httponly" => http_only = true,
            _ => {}
        }
    }
    if !is_nowcoder_host(&domain) {
        return None;
    }
    Some((
        StoredCookie {
            name: name.to_string(),
            value: value.trim().to_string(),
            domain,
            path,
            secure,
            http_only,
            expires_at,
        },
        remove,
    ))
}

fn update_cookies_from_headers(
    cookies: &mut Vec<StoredCookie>,
    headers: &HeaderMap,
    request_url: &Url,
) -> bool {
    let Some(default_host) = request_url.host_str() else {
        return false;
    };
    let mut changed = false;
    for header in headers.get_all(SET_COOKIE).iter() {
        let Ok(raw) = header.to_str() else {
            continue;
        };
        let Some((cookie, remove)) = parse_set_cookie(raw, default_host) else {
            continue;
        };
        let position = cookies.iter().position(|existing| {
            existing.name == cookie.name
                && normalize_cookie_domain(&existing.domain) == cookie.domain
                && existing.path == cookie.path
        });
        if remove {
            if let Some(index) = position {
                cookies.remove(index);
                changed = true;
            }
            continue;
        }
        match position {
            Some(index) => {
                if cookies[index] != cookie {
                    cookies[index] = cookie;
                    changed = true;
                }
            }
            None => {
                cookies.push(cookie);
                changed = true;
            }
        }
    }
    changed
}

fn send_request(
    session: Option<&mut StoredSession>,
    method: Method,
    url_str: &str,
    referer: &str,
    accept: &str,
    body: RequestBody,
) -> Result<HttpResponse, String> {
    let url = Url::parse(url_str).map_err(|error| format!("无法解析牛客请求地址：{error}"))?;
    let client = http_client()?;
    let mut builder = client
        .request(method, url.clone())
        .header("accept", accept)
        .header("origin", WWW_URL)
        .header("referer", referer)
        .header("x-requested-with", "XMLHttpRequest");
    if let Some(current) = session.as_ref() {
        if let Some(cookie_header) = cookie_header_for_url(&current.cookies, &url) {
            builder = builder.header("cookie", cookie_header);
        }
    }
    builder = match body {
        RequestBody::Empty => builder,
        RequestBody::Json(value) => builder
            .header("content-type", "application/json")
            .json(&value),
        RequestBody::Form(pairs) => builder.form(&pairs),
    };
    let response = builder
        .send()
        .map_err(|error| format!("连接牛客失败：{error}"))?;
    let status = response.status();
    let headers = response.headers().clone();
    let raw = response
        .text()
        .map_err(|error| format!("读取牛客响应失败：{error}"))?;
    if let Some(current) = session {
        if update_cookies_from_headers(&mut current.cookies, &headers, &url)
            && current.profile.is_some()
        {
            let _ = save_session(current, KeychainAccess::Background);
        }
    }
    Ok(HttpResponse { status, body: raw })
}

fn json_code(payload: &Value) -> Option<i64> {
    let value = payload.get("code")?;
    value
        .as_i64()
        .or_else(|| value.as_str().and_then(|text| text.parse::<i64>().ok()))
}

fn json_message(payload: &Value) -> String {
    ["msg", "message", "errorMsg", "error"]
        .iter()
        .find_map(|key| payload.get(*key).and_then(Value::as_str))
        .unwrap_or("接口返回失败")
        .to_string()
}

fn parse_json_body(body: &str, context: &str) -> Result<Value, String> {
    serde_json::from_str::<Value>(body)
        .map_err(|_| format!("{context}返回不是 JSON，请求可能被拦截。"))
}

fn ensure_payload_success(payload: &Value, require_auth: bool) -> Result<(), String> {
    if let Some(code) = json_code(payload) {
        if code == 999 && require_auth {
            return Err("牛客登录已过期，请重新登录。".into());
        }
        if code != 0 {
            return Err(format!("牛客接口错误 {code}：{}", json_message(payload)));
        }
    }
    if payload.get("success").and_then(Value::as_bool) == Some(false) {
        return Err(format!("牛客接口失败：{}", json_message(payload)));
    }
    Ok(())
}

fn request_json(
    mut session: Option<&mut StoredSession>,
    url: &str,
    referer: &str,
    require_auth: bool,
) -> Result<Value, String> {
    if require_auth {
        let Some(current) = session.as_ref() else {
            return Err("尚未登录牛客，请先完成登录。".into());
        };
        if current.cookies.is_empty() {
            return Err("尚未登录牛客，请先完成登录。".into());
        }
    }
    let response = send_request(
        session.as_deref_mut(),
        Method::GET,
        url,
        referer,
        "application/json, text/plain, */*",
        RequestBody::Empty,
    )?;
    if matches!(response.status.as_u16(), 401 | 403) {
        return Err("牛客登录已过期，请重新登录。".into());
    }
    if !response.status.is_success() {
        return Err(format!(
            "牛客 HTTP {}：{}",
            response.status.as_u16(),
            brief(&response.body)
        ));
    }
    let payload = parse_json_body(&response.body, "牛客")?;
    ensure_payload_success(&payload, require_auth)?;
    Ok(payload)
}

fn find_value<'a>(value: &'a Value, keys: &[&str], depth: u8) -> Option<&'a Value> {
    if depth == 0 {
        return None;
    }
    match value {
        Value::Object(map) => {
            for key in keys {
                if let Some(found) = map.get(*key) {
                    if !found.is_null() {
                        return Some(found);
                    }
                }
            }
            for (key, candidate) in map {
                let normalized = key
                    .chars()
                    .filter(|character| *character != '_' && *character != '-')
                    .collect::<String>()
                    .to_ascii_lowercase();
                for wanted in keys {
                    let wanted_normalized = wanted
                        .chars()
                        .filter(|character| *character != '_' && *character != '-')
                        .collect::<String>()
                        .to_ascii_lowercase();
                    if normalized == wanted_normalized && !candidate.is_null() {
                        return Some(candidate);
                    }
                }
            }
            for candidate in map.values() {
                if let Some(found) = find_value(candidate, keys, depth - 1) {
                    return Some(found);
                }
            }
            None
        }
        Value::Array(items) => {
            for item in items {
                if let Some(found) = find_value(item, keys, depth - 1) {
                    return Some(found);
                }
            }
            None
        }
        _ => None,
    }
}

fn value_as_string(value: Option<&Value>) -> Option<String> {
    let value = value?;
    match value {
        Value::String(text) => {
            let trimmed = text.trim();
            if trimmed.is_empty() {
                None
            } else {
                Some(trimmed.to_string())
            }
        }
        Value::Number(number) => Some(number.to_string()),
        _ => None,
    }
}

fn value_as_i64(value: Option<&Value>) -> Option<i64> {
    let value = value?;
    value
        .as_i64()
        .or_else(|| value.as_u64().and_then(|number| i64::try_from(number).ok()))
        .or_else(|| value.as_str().and_then(|text| text.trim().parse::<i64>().ok()))
}

fn value_as_bool(value: Option<&Value>) -> Option<bool> {
    let value = value?;
    value.as_bool().or_else(|| {
        value.as_i64().map(|number| number != 0).or_else(|| {
            value.as_str().map(|text| {
                matches!(
                    text.trim().to_ascii_lowercase().as_str(),
                    "true" | "1" | "yes"
                )
            })
        })
    })
}

fn normalize_avatar(raw: Option<&Value>) -> Option<String> {
    let value = value_as_string(raw)?;
    if value.starts_with("//") {
        Some(format!("https:{value}"))
    } else if value.starts_with('/') {
        Some(format!("{WWW_URL}{value}"))
    } else if value.starts_with("http://") || value.starts_with("https://") {
        Some(value)
    } else {
        None
    }
}

fn extract_profile(data: &Value) -> Option<AccountProfile> {
    if !data.is_object() {
        return None;
    }
    let username = value_as_string(find_value(
        data,
        &["nickname", "nickName", "userName", "username", "ownerName"],
        4,
    ))
    .or_else(|| {
        value_as_string(find_value(
            data,
            &["nickname", "nickName", "userName", "username", "ownerName"],
            4,
        ))
    })
    .unwrap_or_else(|| "牛客用户".into());
    let avatar = normalize_avatar(find_value(
        data,
        &[
            "headImgUrl",
            "headImg",
            "avatarUrl",
            "avatar",
            "ownerMainHead",
            "imgUrl",
        ],
        4,
    ));
    let user_id = value_as_i64(find_value(
        data,
        &["userId", "uid", "ownerId", "user_id", "owner_id"],
        4,
    ))
    .or_else(|| value_as_i64(data.get("id")));
    let member_flag = value_as_bool(find_value(
        data,
        &["isMember", "is_member", "isVip", "is_vip", "member"],
        4,
    ))
    .unwrap_or(false);
    let member_level = value_as_i64(find_value(data, &["memberLevel", "member_level"], 4))
        .unwrap_or(0);
    let member_identity = value_as_string(find_value(
        data,
        &["memberIdentity", "member_identity"],
        4,
    ))
    .unwrap_or_default();
    let is_member = member_flag
        || member_level > 0
        || member_identity.to_ascii_uppercase().contains("VIP");
    Some(AccountProfile {
        username,
        avatar,
        user_id,
        is_member,
    })
}

fn check_session(session: &mut StoredSession) -> AuthCheck {
    let url = format!("{WWW_URL}/profile/user-info-v2");
    let response = match send_request(
        Some(session),
        Method::GET,
        &url,
        &format!("{WWW_URL}/"),
        "application/json, text/plain, */*",
        RequestBody::Empty,
    ) {
        Ok(response) => response,
        Err(error) => return AuthCheck::Unavailable(error),
    };
    if matches!(response.status.as_u16(), 401 | 403) {
        return AuthCheck::SignedOut;
    }
    if !response.status.is_success() {
        return AuthCheck::Unavailable(format!(
            "牛客 HTTP {}：{}",
            response.status.as_u16(),
            brief(&response.body)
        ));
    }
    let payload = match parse_json_body(&response.body, "牛客") {
        Ok(payload) => payload,
        Err(error) => return AuthCheck::Unavailable(error),
    };
    let code = json_code(&payload);
    let message = json_message(&payload);
    if code == Some(999) || code == Some(401) || message.contains("未登录") {
        return AuthCheck::SignedOut;
    }
    if let Some(code) = code {
        if code != 0 {
            return AuthCheck::Unavailable(format!("牛客接口错误 {code}：{message}"));
        }
    }
    if payload.get("success").and_then(Value::as_bool) == Some(false) {
        return AuthCheck::Unavailable(format!("牛客接口失败：{message}"));
    }
    let Some(data) = payload.get("data").filter(|value| !value.is_null()) else {
        return AuthCheck::SignedOut;
    };
    match extract_profile(data) {
        Some(profile) if profile.user_id.is_some() || profile.username != "牛客用户" => {
            AuthCheck::SignedIn(profile)
        }
        _ => AuthCheck::SignedOut,
    }
}

fn load_account(access: KeychainAccess) -> Result<NowCoderAccount, String> {
    let mut session = match load_session(access)? {
        SessionLoad::Session(session) => session,
        SessionLoad::Empty => return Ok(NowCoderAccount::disconnected(None)),
        SessionLoad::AuthorizationRequired => return Ok(NowCoderAccount::authorization_required()),
    };
    match check_session(&mut session) {
        AuthCheck::SignedIn(profile) => {
            if session.profile.as_ref() != Some(&profile) {
                session.profile = Some(profile.clone());
                let _ = save_session(&session, access);
            }
            Ok(NowCoderAccount::connected(profile, None))
        }
        AuthCheck::SignedOut => {
            let _ = delete_session(access);
            Ok(NowCoderAccount::disconnected(Some(
                "牛客登录已过期，请重新登录。".into(),
            )))
        }
        AuthCheck::Unavailable(error) => {
            if let Some(profile) = session.profile {
                Ok(NowCoderAccount::connected(
                    profile,
                    Some(format!("暂时无法校验登录状态：{error}")),
                ))
            } else {
                Ok(NowCoderAccount::disconnected(Some(error)))
            }
        }
    }
}

fn cached_account() -> NowCoderAccount {
    let cached = lock_session_cache()
        .ok()
        .and_then(|cache| match cache.as_ref() {
            Some(SessionCache::Session(session)) => Some(SessionCache::Session(session.clone())),
            Some(SessionCache::AuthorizationRequired) => Some(SessionCache::AuthorizationRequired),
            _ => None,
        });
    match cached {
        Some(SessionCache::Session(session)) => match session.profile {
            Some(profile) => NowCoderAccount::connected(profile, None),
            None => NowCoderAccount::disconnected(None),
        },
        Some(SessionCache::AuthorizationRequired) => NowCoderAccount::authorization_required(),
        _ => NowCoderAccount::disconnected(None),
    }
}

pub fn service_account() -> Result<NowCoderAccount, String> {
    let _guard = operation_lock()?;
    load_account(KeychainAccess::Background)
}

pub fn service_restore_session() -> Result<NowCoderAccount, String> {
    let _guard = operation_lock()?;
    load_account(KeychainAccess::Interactive)
}

pub fn service_logout() -> Result<NowCoderAccount, String> {
    let _guard = operation_lock()?;
    delete_session(KeychainAccess::Interactive)?;
    Ok(NowCoderAccount::disconnected(None))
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

fn is_nowcoder_url(url: &Url) -> bool {
    if url.scheme() == "about" && url.path() == "blank" {
        return true;
    }
    matches!(url.scheme(), "http" | "https")
        && url.host_str().map(is_nowcoder_host).unwrap_or(false)
}

fn login_url() -> Result<Url, String> {
    Url::parse(LOGIN_URL).map_err(|error| format!("无法解析牛客登录地址：{error}"))
}

fn webview_data_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_local_data_dir()
        .map_err(|error| format!("无法定位应用本地数据目录：{error}"))?
        .join("nowcoder-webview");
    fs::create_dir_all(&dir).map_err(|error| format!("无法创建牛客登录数据目录：{error}"))?;
    Ok(dir)
}

fn build_login_window(app: &AppHandle) -> Result<tauri::WebviewWindow, String> {
    WebviewWindowBuilder::new(app, LOGIN_WINDOW_LABEL, WebviewUrl::External(login_url()?))
        .title("登录牛客 · 完成后自动返回 FocusCode")
        .inner_size(560.0, 820.0)
        .min_inner_size(440.0, 640.0)
        .center()
        .focused(true)
        .resizable(true)
        .data_directory(webview_data_dir(app)?)
        .enable_clipboard_access()
        .zoom_hotkeys_enabled(true)
        .on_navigation(is_nowcoder_url)
        .build()
        .map_err(|error| format!("无法打开牛客登录窗口：{error}"))
}

fn cookies_for_window(window: &tauri::WebviewWindow) -> Result<Vec<StoredCookie>, String> {
    let cookies = window
        .cookies()
        .map_err(|error| format!("读取牛客登录 Cookie 失败：{error}"))?;
    let now = now_seconds();
    let mut result = Vec::new();
    for cookie in cookies {
        let Some(domain) = cookie.domain() else {
            continue;
        };
        if !is_nowcoder_host(domain) {
            continue;
        }
        let expires_at = cookie.expires_datetime().map(|value| value.unix_timestamp());
        if expires_at.map(|value| value <= now).unwrap_or(false) {
            continue;
        }
        let name = cookie.name().trim();
        if name.is_empty() {
            continue;
        }
        result.push(StoredCookie {
            name: name.to_string(),
            value: cookie.value().to_string(),
            domain: normalize_cookie_domain(domain),
            path: cookie.path().unwrap_or("/").to_string(),
            secure: cookie.secure().unwrap_or(false),
            http_only: cookie.http_only().unwrap_or(false),
            expires_at,
        });
    }
    result.sort_by(|left, right| {
        left.domain
            .cmp(&right.domain)
            .then_with(|| left.path.cmp(&right.path))
            .then_with(|| left.name.cmp(&right.name))
    });
    Ok(result)
}

fn cookie_fingerprint(cookies: &[StoredCookie]) -> String {
    let mut parts = cookies
        .iter()
        .map(|cookie| {
            format!(
                "{}|{}|{}|{}",
                cookie.domain, cookie.path, cookie.name, cookie.value
            )
        })
        .collect::<Vec<_>>();
    parts.sort();
    parts.join("\n")
}

fn is_nowcoder_cookie(cookie: &Cookie<'_>) -> bool {
    cookie
        .domain()
        .map(is_nowcoder_host)
        .unwrap_or(false)
}

#[tauri::command]
pub async fn nowcoder_account() -> Result<NowCoderAccount, String> {
    tauri::async_runtime::spawn_blocking(service_account)
        .await
        .map_err(join_error)?
}

#[tauri::command]
pub async fn nowcoder_restore_session() -> Result<NowCoderAccount, String> {
    tauri::async_runtime::spawn_blocking(service_restore_session)
        .await
        .map_err(join_error)?
}

#[tauri::command]
pub async fn nowcoder_begin_login(app: AppHandle) -> Result<(), String> {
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
pub async fn nowcoder_login_state(app: AppHandle) -> Result<NowCoderLoginState, String> {
    let Some(window) = app.get_webview_window(LOGIN_WINDOW_LABEL) else {
        let account =
            tauri::async_runtime::spawn_blocking(|| load_account(KeychainAccess::Background))
                .await
                .map_err(join_error)??;
        return Ok(NowCoderLoginState {
            account,
            window_open: false,
        });
    };
    let cookie_window = window.clone();
    let cookies = tauri::async_runtime::spawn_blocking(move || cookies_for_window(&cookie_window))
        .await
        .map_err(join_error)??;
    if cookies.is_empty() {
        return Ok(NowCoderLoginState {
            account: cached_account(),
            window_open: true,
        });
    }
    let fingerprint = cookie_fingerprint(&cookies);
    if login_probe_matches(&fingerprint) {
        return Ok(NowCoderLoginState {
            account: cached_account(),
            window_open: true,
        });
    }
    let candidate_cookies = cookies.clone();
    let check = tauri::async_runtime::spawn_blocking(move || {
        let mut candidate = StoredSession {
            cookies: candidate_cookies,
            profile: None,
        };
        check_session(&mut candidate)
    })
    .await
    .map_err(join_error)?;
    match check {
        AuthCheck::SignedIn(profile) => {
            let stored = StoredSession {
                cookies,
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
            Ok(NowCoderLoginState {
                account: NowCoderAccount::connected(profile, None),
                window_open: false,
            })
        }
        AuthCheck::SignedOut => {
            set_login_probe(fingerprint);
            Ok(NowCoderLoginState {
                account: cached_account(),
                window_open: true,
            })
        }
        AuthCheck::Unavailable(error) => {
            let account = cached_account();
            let account = if account.connected {
                NowCoderAccount::connected(
                    AccountProfile {
                        username: account.username.unwrap_or_else(|| "牛客用户".into()),
                        avatar: account.avatar,
                        user_id: account.user_id,
                        is_member: account.is_member,
                    },
                    Some(error),
                )
            } else {
                NowCoderAccount::disconnected(Some(error))
            };
            Ok(NowCoderLoginState {
                account,
                window_open: true,
            })
        }
    }
}

#[tauri::command]
pub async fn nowcoder_cancel_login(app: AppHandle) -> Result<(), String> {
    reset_login_probe();
    if let Some(window) = app.get_webview_window(LOGIN_WINDOW_LABEL) {
        window
            .close()
            .map_err(|error| format!("无法关闭牛客登录窗口：{error}"))?;
    }
    Ok(())
}

pub(crate) async fn clear_login_webview_cookies(app: &AppHandle) -> Result<(), String> {
    let window = match app.get_webview_window(LOGIN_WINDOW_LABEL) {
        Some(window) => window,
        None => WebviewWindowBuilder::new(app, LOGIN_WINDOW_LABEL, WebviewUrl::External(login_url()?))
            .title("牛客登录")
            .inner_size(1.0, 1.0)
            .visible(false)
            .skip_taskbar(true)
            .data_directory(webview_data_dir(app)?)
            .on_navigation(is_nowcoder_url)
            .build()
            .map_err(|error| format!("无法清理牛客登录窗口：{error}"))?,
    };
    tauri::async_runtime::spawn_blocking(move || {
        for _ in 0..28 {
            let cookies = window.cookies().unwrap_or_default();
            let targets = cookies
                .into_iter()
                .filter(is_nowcoder_cookie)
                .collect::<Vec<_>>();
            if !targets.is_empty() {
                for cookie in targets {
                    let _ = window.delete_cookie(cookie);
                }
            }
            let remaining = window
                .cookies()
                .unwrap_or_default()
                .into_iter()
                .filter(is_nowcoder_cookie)
                .count();
            if remaining == 0 {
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
pub async fn nowcoder_logout(app: AppHandle) -> Result<NowCoderAccount, String> {
    reset_login_probe();
    tauri::async_runtime::spawn_blocking(service_logout)
        .await
        .map_err(join_error)??;
    let _ = clear_login_webview_cookies(&app).await;
    Ok(NowCoderAccount::disconnected(None))
}

fn build_url(base: &str, pathname: &str, query: &[(&str, String)]) -> Result<String, String> {
    let mut url = Url::parse(&format!("{base}{pathname}"))
        .map_err(|error| format!("无法解析牛客请求地址：{error}"))?;
    if !query.is_empty() {
        let mut pairs = url.query_pairs_mut();
        for (key, value) in query {
            pairs.append_pair(key, value);
        }
    }
    Ok(url.into())
}

fn param_i64(params: &Value, key: &str) -> Option<i64> {
    params
        .get(key)
        .and_then(|value| {
            value
                .as_i64()
                .or_else(|| value.as_str().and_then(|text| text.parse::<i64>().ok()))
        })
}

fn required_i64(params: &Value, key: &str, min: i64, max: i64) -> Result<i64, String> {
    let value = param_i64(params, key)
        .ok_or_else(|| format!("缺少有效参数 {key}。"))?;
    if value < min || value > max {
        return Err(format!("参数 {key} 超出允许范围。"));
    }
    Ok(value)
}

fn param_string(params: &Value, key: &str) -> Option<String> {
    params.get(key).and_then(|value| match value {
        Value::String(text) if !text.trim().is_empty() => Some(text.trim().to_string()),
        Value::Number(number) => Some(number.to_string()),
        _ => None,
    })
}

fn required_uuid(params: &Value, key: &str) -> Result<String, String> {
    let uuid = param_string(params, key).ok_or_else(|| format!("缺少参数 {key}。"))?;
    if uuid.len() < 8
        || uuid.len() > 80
        || !uuid
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || character == '-' || character == '_')
    {
        return Err("无效的牛客题目 UUID。".into());
    }
    Ok(uuid)
}

fn practice_referer() -> &'static str {
    "https://www.nowcoder.com/practice"
}

fn read_resource(resource: &str, params: Value) -> Result<Value, String> {
    let mut session = match load_session(KeychainAccess::Background)? {
        SessionLoad::Session(session) => Some(session),
        SessionLoad::Empty | SessionLoad::AuthorizationRequired => None,
    };
    match resource {
        "topics" => {
            let url = build_url(
                WWW_URL,
                "/api/questiontraining/coding/getQuestionTopic",
                &[],
            )?;
            request_json(session.as_mut(), &url, &format!("{WWW_URL}/"), false)
        }
        "knowledge" => {
            let pid = required_i64(&params, "pid", 1, 100_000_000)?;
            let url = build_url(
                GATEWAY_URL,
                "/api/sparta/coding/getKnowledgeQuestionList",
                &[("pid", pid.to_string())],
            )?;
            request_json(session.as_mut(), &url, practice_referer(), false)
        }
        "topic_questions" => {
            let topic_id = required_i64(&params, "topicId", 1, 100_000_000)?;
            let page = param_i64(&params, "page").unwrap_or(1).max(1);
            let page_size = param_i64(&params, "pageSize")
                .unwrap_or(50)
                .clamp(1, 100);
            let mut query = vec![
                ("topicId", topic_id.to_string()),
                ("page", page.to_string()),
                ("pageSize", page_size.to_string()),
            ];
            if let Some(difficulty) = param_i64(&params, "difficulty") {
                if (1..=5).contains(&difficulty) {
                    query.push(("difficulty", difficulty.to_string()));
                }
            }
            if let Some(judge_status) = param_i64(&params, "judgeStatus") {
                if (1..=3).contains(&judge_status) {
                    query.push(("judgeStatus", judge_status.to_string()));
                }
            }
            if let Some(title) = param_string(&params, "title") {
                if title.chars().count() <= 80 {
                    query.push(("title", title));
                }
            }
            if let Some(tags) = param_string(&params, "tags") {
                if tags.len() <= 120
                    && tags
                        .chars()
                        .all(|character| character.is_ascii_digit() || character == ',' || character == ' ')
                {
                    query.push(("tags", tags));
                }
            }
            if let Some(order) = param_string(&params, "order") {
                let allowed = matches!(
                    order.as_str(),
                    "questionId" | "difficulty" | "acceptRate" | "total" | "time"
                );
                if allowed {
                    query.push(("order", order));
                }
            }
            if let Some(asc) = params.get("asc").and_then(Value::as_bool) {
                query.push(("asc", asc.to_string()));
            }
            let url = build_url(
                WWW_URL,
                "/api/questiontraining/coding/getTopicQuestion",
                &query,
            )?;
            request_json(session.as_mut(), &url, practice_referer(), false)
        }
        "question_detail" => {
            let uuid = required_uuid(&params, "uuid")?;
            let url = build_url(
                QUESTION_BANK_URL,
                "/api/qmp/question/detail/by-uuid",
                &[
                    ("uuid", uuid),
                    ("version", "3".into()),
                    ("sceneType", "3001".into()),
                ],
            )?;
            request_json(session.as_mut(), &url, practice_referer(), false)
        }
        "problem_html" => {
            let uuid = required_uuid(&params, "uuid")?;
            let mut query = Vec::new();
            if let Some(tp_id) = param_i64(&params, "tpId") {
                if tp_id > 0 && tp_id <= 100_000_000 {
                    query.push(("tpId", tp_id.to_string()));
                }
            }
            if let Some(tq_id) = param_i64(&params, "tqId") {
                if tq_id > 0 && tq_id <= 100_000_000 {
                    query.push(("tqId", tq_id.to_string()));
                }
            }
            let url = build_url(WWW_URL, &format!("/practice/{uuid}"), &query)?;
            let response = send_request(
                session.as_mut(),
                Method::GET,
                &url,
                &format!("{WWW_URL}/"),
                "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
                RequestBody::Empty,
            )?;
            if !response.status.is_success() {
                return Err(format!(
                    "牛客题目页 HTTP {}：{}",
                    response.status.as_u16(),
                    brief(&response.body)
                ));
            }
            Ok(Value::String(response.body))
        }
        "question_count" => {
            let topic_id = required_i64(&params, "topicId", 1, 100_000_000)?;
            let url = build_url(
                WWW_URL,
                "/api/questiontraining/coding/getQuestionCount",
                &[("topicId", topic_id.to_string())],
            )?;
            request_json(session.as_mut(), &url, practice_referer(), true)
        }
        "submission_history" => {
            let problem_id = required_i64(&params, "problemId", 1, 1_000_000_000)?;
            let url = build_url(
                WWW_URL,
                "/problem/coding/submission/history",
                &[("problemId", problem_id.to_string())],
            )?;
            request_json(session.as_mut(), &url, practice_referer(), true)
        }
        "submission_detail" => {
            let id = param_string(&params, "id").ok_or_else(|| "缺少提交记录 ID。".to_string())?;
            if id.is_empty() || id.len() > 40 || !id.chars().all(|character| character.is_ascii_alphanumeric()) {
                return Err("无效的提交记录 ID。".into());
            }
            let url = build_url(
                WWW_URL,
                "/problem/coding/submission/detail",
                &[("id", id)],
            )?;
            request_json(session.as_mut(), &url, practice_referer(), true)
        }
        "latest_submission" | "latest_accept_submission" => {
            let question_id = required_i64(&params, "questionId", 1, 1_000_000_000)?;
            let pathname = if resource == "latest_submission" {
                "/practice/latestSubmission"
            } else {
                "/practice/latestAcceptSubmission"
            };
            let url = build_url(
                WWW_URL,
                pathname,
                &[("questionId", question_id.to_string())],
            )?;
            request_json(session.as_mut(), &url, practice_referer(), true)
        }
        "favorite_status" => {
            let question_id = required_i64(&params, "questionId", 1, 1_000_000_000)?;
            let url = build_url(
                WWW_URL,
                "/sns/is-follow",
                &[
                    ("entityId", question_id.to_string()),
                    ("entityType", "3".into()),
                ],
            )?;
            request_json(session.as_mut(), &url, practice_referer(), true)
        }
        other => Err(format!("不支持的牛客读取能力：{other}")),
    }
}

pub fn service_read(resource: &str, params: Value) -> Result<Value, String> {
    let _guard = operation_lock()?;
    if !params.is_object() {
        return Err("牛客请求参数必须是对象。".into());
    }
    read_resource(resource, params)
}

#[tauri::command]
pub async fn nowcoder_read(resource: String, params: Option<Value>) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        service_read(&resource, params.unwrap_or_else(|| json!({})))
    })
    .await
    .map_err(join_error)?
}

fn access_token(session: &mut StoredSession) -> Result<String, String> {
    let url = build_url(
        GATEWAY_URL,
        "/api/sparta/base-oauth/access-token",
        &[("sceneType", "1".into())],
    )?;
    let payload = request_json(Some(session), &url, practice_referer(), true)?;
    let token = value_as_string(find_value(
        &payload,
        &["accessToken", "access_token", "token"],
        3,
    ))
    .ok_or_else(|| "牛客没有返回判题授权 token。".to_string())?;
    Ok(token)
}

fn extract_submission_id(payload: &Value) -> Option<String> {
    let data = payload.get("data").unwrap_or(payload);
    let keys = ["submissionId", "submission_id", "id"];
    value_as_string(find_value(data, &keys, 3))
        .or_else(|| value_as_string(data.get("data")))
        .or_else(|| value_as_string(Some(data)))
        .filter(|value| value.chars().all(|character| character.is_ascii_alphanumeric()))
}

fn strip_html_text(raw: &str) -> String {
    let mut text = raw
        .replace("<br>", "\n")
        .replace("<br/>", "\n")
        .replace("<br />", "\n")
        .replace("</div>", "\n")
        .replace("</p>", "\n")
        .replace("</pre>", "\n")
        .replace("</li>", "\n")
        .replace("&nbsp;", " ")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&amp;", "&");
    let mut output = String::with_capacity(text.len());
    let mut in_tag = false;
    for character in text.drain(..) {
        match character {
            '<' => in_tag = true,
            '>' => in_tag = false,
            _ if !in_tag => output.push(character),
            _ => {}
        }
    }
    output = output
        .lines()
        .map(|line| line.trim_end())
        .collect::<Vec<_>>()
        .join("\n");
    output.trim().to_string()
}

fn extract_judge_status(payload: &Value) -> Option<i64> {
    let data = payload
        .get("data")
        .filter(|value| value.is_object())
        .unwrap_or(payload);
    value_as_i64(data.get("status")).or_else(|| value_as_i64(data.get("statusCode")))
}

fn extract_judge_text(payload: &Value, key: &str) -> String {
    let data = payload
        .get("data")
        .filter(|value| value.is_object())
        .unwrap_or(payload);
    data.get(key)
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string()
}

fn build_judge_result(
    payload: &Value,
    submission_id: &str,
    submit_type: i64,
) -> Value {
    let data = payload
        .get("data")
        .filter(|value| value.is_object())
        .unwrap_or(payload);
    let status = extract_judge_status(payload).unwrap_or(0);
    let right_case_num = value_as_i64(data.get("rightCaseNum")).unwrap_or(0);
    let all_case_num = value_as_i64(data.get("allCaseNum")).unwrap_or(0);
    let time_consumption = value_as_i64(data.get("timeConsumption")).unwrap_or(0);
    let memory_consumption = value_as_i64(data.get("memoryConsumption")).unwrap_or(0);
    let judge_reply = strip_html_text(&extract_judge_text(payload, "judgeReplyDesc"));
    let desc = strip_html_text(&extract_judge_text(payload, "desc"));
    let memo = strip_html_text(&extract_judge_text(payload, "memo"));
    let stdout = data
        .get("stdout")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let user_output = data
        .get("userOutput")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let expected_output = data
        .get("expectedOutput")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let user_input = data
        .get("userInput")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string();
    let is_self_test = submit_type == 2 || data.get("isSelfTest").and_then(Value::as_bool) == Some(true);
    let default_verdict = match status {
        4 => "答案错误",
        5 if is_self_test => "自测通过",
        5 => "通过全部用例",
        6 => "运行超时",
        12 => "编译错误",
        14 => "系统错误",
        28 => "执行完成",
        107 => "结果已隐藏",
        _ => "判题结束",
    };
    let verdict = if !judge_reply.is_empty() {
        judge_reply.clone()
    } else if !desc.is_empty() {
        desc.clone()
    } else {
        default_verdict.to_string()
    };
    let passed = if status == 5 {
        Some(true)
    } else if status == 28 {
        None
    } else {
        Some(false)
    };
    let mut lines = vec![verdict.clone()];
    if !desc.is_empty() && desc != verdict {
        lines.push(desc.clone());
    }
    if all_case_num > 0 {
        lines.push(format!(
            "{}：{right_case_num}/{all_case_num}",
            if is_self_test { "自测用例通过" } else { "用例通过" }
        ));
    }
    if time_consumption > 0 {
        lines.push(format!("运行时间：{time_consumption} ms"));
    }
    if memory_consumption > 0 {
        lines.push(format!("占用内存：{memory_consumption} KB"));
    }
    if !stdout.is_empty() {
        lines.push(format!("标准输出：\n{stdout}"));
    }
    if !user_output.is_empty() {
        lines.push(format!("实际输出：\n{user_output}"));
    }
    if !expected_output.is_empty() {
        lines.push(format!("预期输出：\n{expected_output}"));
    }
    if !memo.is_empty() && memo != desc && memo != verdict {
        lines.push(memo);
    }
    json!({
        "submissionId": submission_id,
        "status": status,
        "finished": true,
        "passed": passed,
        "verdict": verdict,
        "output": lines.join("\n"),
        "rightCaseNum": right_case_num,
        "allCaseNum": all_case_num,
        "timeConsumption": time_consumption,
        "memoryConsumption": memory_consumption,
        "isSelfTest": is_self_test,
        "stdout": stdout,
        "userOutput": user_output,
        "expectedOutput": expected_output,
        "userInput": user_input,
    })
}

fn judge_on_nowcoder(
    question_id: i64,
    code: String,
    language: Option<i64>,
    submit_type: i64,
    self_input: Option<String>,
    self_output: Option<String>,
) -> Result<Value, String> {
    if question_id <= 0 {
        return Err("无效的牛客题目 ID。".into());
    }
    if !matches!(submit_type, 1 | 2) {
        return Err("不支持的牛客提交类型。".into());
    }
    if code.trim().is_empty() {
        return Err("代码不能为空。".into());
    }
    if code.len() > 1_000_000 {
        return Err("代码长度超出限制。".into());
    }
    let language = language.unwrap_or(4);
    if !(1..=50).contains(&language) {
        return Err("不支持的牛客语言 ID。".into());
    }
    let mut session = match load_session(KeychainAccess::Background)? {
        SessionLoad::Session(session) => session,
        SessionLoad::AuthorizationRequired => {
            return Err("请先恢复已保存的牛客登录凭据。".into())
        }
        SessionLoad::Empty => return Err("尚未登录牛客，请先完成登录。".into()),
    };
    if session.profile.is_none() {
        match check_session(&mut session) {
            AuthCheck::SignedIn(profile) => {
                session.profile = Some(profile);
                save_session(&session, KeychainAccess::Background)?;
            }
            AuthCheck::SignedOut => {
                let _ = delete_session(KeychainAccess::Background);
                return Err("牛客登录已过期，请重新登录。".into());
            }
            AuthCheck::Unavailable(error) => return Err(error),
        }
    }
    let profile = session
        .profile
        .clone()
        .ok_or_else(|| "无法读取牛客账号信息，请重新登录。".to_string())?;
    let user_id = profile
        .user_id
        .ok_or_else(|| "无法读取牛客用户 ID，请退出后重新登录。".to_string())?;
    let app_id = if profile.is_member { 9 } else { 5 };
    let mut token = access_token(&mut session)?;
    let submit_url = format!("{VICTORINOX_URL}/api/service/judge/submit");
    let mut submission_id: Option<String> = None;
    for attempt in 0..2 {
        let mut body = json!({
            "tagId": 0,
            "appId": app_id,
            "userId": user_id,
            "submitType": submit_type,
            "remark": "",
            "token": token,
            "content": code,
            "questionId": question_id,
            "language": language,
        });
        if submit_type == 2 {
            if let Some(object) = body.as_object_mut() {
                object.insert(
                    "selfInputData".into(),
                    Value::String(self_input.clone().unwrap_or_default()),
                );
                object.insert(
                    "selfOutputData".into(),
                    Value::String(self_output.clone().unwrap_or_default()),
                );
            }
        }
        let response = send_request(
            Some(&mut session),
            Method::POST,
            &submit_url,
            practice_referer(),
            "application/json, text/plain, */*",
            RequestBody::Json(body),
        )?;
        if matches!(response.status.as_u16(), 401 | 403) {
            return Err("牛客登录已过期，请重新登录。".into());
        }
        if !response.status.is_success() {
            return Err(format!(
                "牛客提交 HTTP {}：{}",
                response.status.as_u16(),
                brief(&response.body)
            ));
        }
        let payload = parse_json_body(&response.body, "牛客判题")?;
        let code_value = json_code(&payload);
        if code_value == Some(682) && attempt == 0 {
            token = access_token(&mut session)?;
            continue;
        }
        if let Err(error) = ensure_payload_success(&payload, true) {
            return Err(format!("牛客提交失败：{error}"));
        }
        submission_id = extract_submission_id(&payload);
        if submission_id.is_some() {
            break;
        }
        return Err(format!(
            "牛客没有返回提交 ID：{}",
            json_message(&payload)
        ));
    }
    let submission_id = submission_id.ok_or_else(|| "牛客提交失败，未返回提交 ID。".to_string())?;
    let mut poll_token = token;
    let mut token_refreshed = false;
    let started = SystemTime::now();
    let max_wait = Duration::from_secs(32);
    let mut network_failures = 0;
    for attempt in 0..38 {
        let sleep_ms = if attempt == 0 { 600 } else { 900 };
        std::thread::sleep(Duration::from_millis(sleep_ms));
        let url = build_url(
            VICTORINOX_URL,
            "/api/service/judge/submit-status",
            &[
                ("userId", user_id.to_string()),
                ("appId", app_id.to_string()),
                ("tagId", "0".into()),
                ("id", submission_id.clone()),
                ("submitType", submit_type.to_string()),
                ("token", poll_token.clone()),
            ],
        )?;
        let response = match send_request(
            Some(&mut session),
            Method::GET,
            &url,
            practice_referer(),
            "application/json, text/plain, */*",
            RequestBody::Empty,
        ) {
            Ok(response) => response,
            Err(error) => {
                network_failures += 1;
                if network_failures >= 3 {
                    return Err(format!(
                        "查询牛客判题结果失败：{error}。提交已创建（{submission_id}），FocusCode 不会自动重复提交。"
                    ));
                }
                continue;
            }
        };
        if !response.status.is_success() {
            network_failures += 1;
            if network_failures >= 3 {
                return Err(format!(
                    "牛客判题状态 HTTP {}：{}。提交已创建（{submission_id}）。",
                    response.status.as_u16(),
                    brief(&response.body)
                ));
            }
            continue;
        }
        let Ok(payload) = parse_json_body(&response.body, "牛客判题状态") else {
            network_failures += 1;
            if network_failures >= 3 {
                return Err(format!(
                    "牛客判题状态解析失败。提交已创建（{submission_id}），请稍后到牛客查看。"
                ));
            }
            continue;
        };
        network_failures = 0;
        let code_value = json_code(&payload);
        if code_value == Some(682) && !token_refreshed {
            poll_token = access_token(&mut session)?;
            token_refreshed = true;
            continue;
        }
        if let Err(error) = ensure_payload_success(&payload, true) {
            return Err(format!(
                "牛客判题状态失败：{error}。提交已创建（{submission_id}）。"
            ));
        }
        if let Some(status) = extract_judge_status(&payload) {
            if status >= 3 {
                return Ok(build_judge_result(&payload, &submission_id, submit_type));
            }
        } else {
            let error_text = extract_judge_text(&payload, "error");
            if !error_text.is_empty() {
                return Err(format!("牛客判题失败：{error_text}"));
            }
        }
        if started.elapsed().unwrap_or_default() >= max_wait {
            break;
        }
    }
    Err(format!(
        "牛客判题超过 32 秒仍未完成。提交已创建（{submission_id}），请稍后到牛客提交记录查看；FocusCode 不会自动重复提交。"
    ))
}

pub fn service_judge(
    question_id: i64,
    code: String,
    language: Option<i64>,
    submit_type: i64,
    self_input: Option<String>,
    self_output: Option<String>,
) -> Result<Value, String> {
    let _guard = operation_lock()?;
    judge_on_nowcoder(
        question_id,
        code,
        language,
        submit_type,
        self_input,
        self_output,
    )
}

#[tauri::command]
pub async fn nowcoder_judge(
    question_id: i64,
    code: String,
    language: Option<i64>,
    submit_type: i64,
    self_input: Option<String>,
    self_output: Option<String>,
) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || {
        service_judge(
            question_id,
            code,
            language,
            submit_type,
            self_input,
            self_output,
        )
    })
    .await
    .map_err(join_error)?
}

fn set_favorite(question_id: i64, follow: bool) -> Result<Value, String> {
    if question_id <= 0 {
        return Err("无效的牛客题目 ID。".into());
    }
    let mut session = match load_session(KeychainAccess::Background)? {
        SessionLoad::Session(session) => session,
        SessionLoad::AuthorizationRequired => {
            return Err("请先恢复已保存的牛客登录凭据。".into())
        }
        SessionLoad::Empty => return Err("尚未登录牛客，请先完成登录。".into()),
    };
    if session.profile.is_none() {
        match check_session(&mut session) {
            AuthCheck::SignedIn(profile) => {
                session.profile = Some(profile);
                save_session(&session, KeychainAccess::Background)?;
            }
            AuthCheck::SignedOut => {
                let _ = delete_session(KeychainAccess::Background);
                return Err("牛客登录已过期，请重新登录。".into());
            }
            AuthCheck::Unavailable(error) => return Err(error),
        }
    }
    let pathname = if follow { "/sns/follow" } else { "/sns/unfollow" };
    let url = format!("{WWW_URL}{pathname}");
    let response = send_request(
        Some(&mut session),
        Method::POST,
        &url,
        practice_referer(),
        "application/json, text/plain, */*",
        RequestBody::Form(vec![
            ("id".into(), question_id.to_string()),
            ("type".into(), "3".into()),
        ]),
    )?;
    if matches!(response.status.as_u16(), 401 | 403) {
        return Err("牛客登录已过期，请重新登录。".into());
    }
    if !response.status.is_success() {
        return Err(format!(
            "牛客收藏 HTTP {}：{}",
            response.status.as_u16(),
            brief(&response.body)
        ));
    }
    let payload = parse_json_body(&response.body, "牛客收藏")?;
    ensure_payload_success(&payload, true)?;
    if payload.get("success").and_then(Value::as_bool) == Some(true) || json_code(&payload) == Some(0) {
        Ok(json!({ "following": follow }))
    } else {
        Err(format!("牛客收藏失败：{}", json_message(&payload)))
    }
}

pub fn service_set_favorite(question_id: i64, follow: bool) -> Result<Value, String> {
    let _guard = operation_lock()?;
    set_favorite(question_id, follow)
}

#[tauri::command]
pub async fn nowcoder_set_favorite(question_id: i64, follow: bool) -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(move || service_set_favorite(question_id, follow))
        .await
        .map_err(join_error)?
}

pub fn cleanup_legacy_credentials(app: &AppHandle) {
    let mut candidates = vec![PathBuf::from(".focuscode-nowcoder.local.json")];
    if let Ok(dir) = app.path().app_local_data_dir() {
        candidates.push(dir.join(".focuscode-nowcoder.local.json"));
    }
    if let Ok(dir) = app.path().app_data_dir() {
        candidates.push(dir.join(".focuscode-nowcoder.local.json"));
    }
    for candidate in candidates {
        let _ = fs::remove_file(candidate);
    }
}
