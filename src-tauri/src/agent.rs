use crate::credentials::{self, KeychainAccess};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::io::{BufRead, BufReader};
use std::sync::{Mutex, OnceLock};
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::AppHandle;

const CONFIG_FILE: &str = "agent-config.json";
const KEYRING_SERVICE: &str = "com.focuscode.agent";
const KEYRING_ACCOUNT: &str = "default";
const DEEPSEEK_BASE_URL: &str = "https://api.deepseek.com";
const DEEPSEEK_DEFAULT_MODEL: &str = "deepseek-flash";
const DEEPSEEK_PRO_MODEL: &str = "deepseek-v4-pro";

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentToolCall {
    id: String,
    name: String,
    arguments: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct AgentMessage {
    role: String,
    content: String,
    #[serde(default)]
    tool_calls: Option<Vec<AgentToolCall>>,
    #[serde(default)]
    tool_call_id: Option<String>,
}

#[derive(Debug, Deserialize)]
struct AgentToolDefinition {
    name: String,
    description: String,
    parameters: Value,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentModelRequest {
    request_id: String,
    messages: Vec<AgentMessage>,
    tools: Vec<AgentToolDefinition>,
    max_output_tokens: Option<u32>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentModelEvent {
    #[serde(rename = "type")]
    event_type: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    delta: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    call: Option<AgentToolCall>,
    #[serde(skip_serializing_if = "Option::is_none")]
    input_tokens: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    output_tokens: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    reason: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    message: Option<String>,
}

impl AgentModelEvent {
    fn text_delta(delta: String) -> Self {
        Self {
            event_type: "text-delta".into(),
            delta: Some(delta),
            call: None,
            input_tokens: None,
            output_tokens: None,
            reason: None,
            message: None,
        }
    }

    fn tool_call(call: AgentToolCall) -> Self {
        Self {
            event_type: "tool-call".into(),
            delta: None,
            call: Some(call),
            input_tokens: None,
            output_tokens: None,
            reason: None,
            message: None,
        }
    }

    fn usage(input_tokens: Option<u64>, output_tokens: Option<u64>) -> Self {
        Self {
            event_type: "usage".into(),
            delta: None,
            call: None,
            input_tokens,
            output_tokens,
            reason: None,
            message: None,
        }
    }

    fn done(reason: Option<String>) -> Self {
        Self {
            event_type: "done".into(),
            delta: None,
            call: None,
            input_tokens: None,
            output_tokens: None,
            reason,
            message: None,
        }
    }

    fn error(message: impl Into<String>) -> Self {
        Self {
            event_type: "error".into(),
            delta: None,
            call: None,
            input_tokens: None,
            output_tokens: None,
            reason: None,
            message: Some(message.into()),
        }
    }
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentConfigView {
    provider: String,
    base_url: String,
    model: String,
    has_api_key: bool,
    configured: bool,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentConfigInput {
    provider: Option<String>,
    base_url: Option<String>,
    model: Option<String>,
    api_key: Option<String>,
    clear_api_key: Option<bool>,
}

#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct StoredAgentConfig {
    #[serde(default = "default_stored_version")]
    version: u32,
    #[serde(default)]
    provider: Option<String>,
    base_url: String,
    model: String,
}

fn default_stored_version() -> u32 {
    1
}

#[derive(Debug)]
struct ProviderConfig {
    base_url: String,
    model: String,
    api_key: String,
}

#[derive(Default)]
struct ToolAccumulator {
    id: String,
    name: String,
    arguments: String,
}

fn cancelled_requests() -> &'static Mutex<HashSet<String>> {
    static REQUESTS: OnceLock<Mutex<HashSet<String>>> = OnceLock::new();
    REQUESTS.get_or_init(|| Mutex::new(HashSet::new()))
}

fn is_cancelled(request_id: &str) -> bool {
    cancelled_requests()
        .lock()
        .map(|requests| requests.contains(request_id))
        .unwrap_or(false)
}

fn clear_cancelled(request_id: &str) {
    if let Ok(mut requests) = cancelled_requests().lock() {
        requests.remove(request_id);
    }
}

fn config_path(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    crate::auth::shared_data_dir(app).map(|directory| directory.join(CONFIG_FILE))
}

fn normalize_base_url(raw: &str) -> Result<String, String> {
    let url = reqwest::Url::parse(raw.trim()).map_err(|_| "模型接口地址不是有效 URL。")?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err("模型接口只支持 HTTP 或 HTTPS。".into());
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err("模型接口地址不能包含用户名或密码。".into());
    }
    if url.query().is_some() || url.fragment().is_some() {
        return Err("模型接口地址不能包含查询参数或锚点。".into());
    }
    Ok(url.as_str().trim_end_matches('/').to_string())
}

fn normalize_model(raw: &str) -> Result<String, String> {
    let model = raw.trim();
    if model.is_empty() {
        return Err("请填写模型名称。".into());
    }
    if model.chars().count() > 200 {
        return Err("模型名称过长。".into());
    }
    Ok(model.to_string())
}

fn normalize_provider(raw: Option<&str>) -> Result<&'static str, String> {
    match raw.unwrap_or("custom") {
        "deepseek" => Ok("deepseek"),
        "custom" => Ok("custom"),
        _ => Err("不支持的模型 Provider。".into()),
    }
}

fn infer_provider(raw_provider: Option<&str>, base_url: &str) -> Result<String, String> {
    match raw_provider {
        Some("deepseek") => Ok("deepseek".into()),
        Some("custom") => Ok("custom".into()),
        Some(_) => Err("不支持的模型 Provider。".into()),
        None => {
            let host = reqwest::Url::parse(base_url)
                .ok()
                .and_then(|url| url.host_str().map(str::to_ascii_lowercase));
            Ok(if host.as_deref() == Some("api.deepseek.com") {
                "deepseek".into()
            } else {
                "custom".into()
            })
        }
    }
}

fn resolve_provider_config(
    provider: &'static str,
    base_url: Option<&str>,
    model: Option<&str>,
) -> Result<(String, String), String> {
    if provider == "deepseek" {
        return Ok((
            DEEPSEEK_BASE_URL.to_string(),
            normalize_deepseek_model(model).to_string(),
        ));
    }
    let base_url = normalize_base_url(base_url.unwrap_or(""))?;
    let model = normalize_model(model.unwrap_or(""))?;
    Ok((base_url, model))
}

fn normalize_deepseek_model(raw: Option<&str>) -> &'static str {
    match raw.map(|model| model.trim().to_ascii_lowercase()).as_deref() {
        Some(DEEPSEEK_PRO_MODEL) | Some("deepseek-pro") | Some("deepseek-reasoner") => {
            DEEPSEEK_PRO_MODEL
        }
        _ => DEEPSEEK_DEFAULT_MODEL,
    }
}

fn read_stored_config(app: &AppHandle) -> Result<Option<StoredAgentConfig>, String> {
    let path = config_path(app)?;
    let raw = match fs::read_to_string(&path) {
        Ok(raw) => raw,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(error) => return Err(format!("读取教练模型配置失败：{error}")),
    };
    let parsed: StoredAgentConfig =
        serde_json::from_str(&raw).map_err(|_| "教练模型配置格式无效。".to_string())?;
    let provider = infer_provider(parsed.provider.as_deref(), &parsed.base_url)?;
    let (base_url, model) = resolve_provider_config(
        if provider == "deepseek" {
            "deepseek"
        } else {
            "custom"
        },
        Some(&parsed.base_url),
        Some(&parsed.model),
    )?;
    Ok(Some(StoredAgentConfig {
        version: 2,
        provider: Some(provider),
        base_url,
        model,
    }))
}

fn read_api_key() -> Result<Option<String>, String> {
    match credentials::read(KEYRING_SERVICE, KEYRING_ACCOUNT, KeychainAccess::Background) {
        Ok(value) => Ok(value.filter(|secret| !secret.trim().is_empty())),
        Err(credentials::CredentialError::AuthorizationRequired) => Ok(None),
        Err(error) => Err(format!("读取模型凭据失败：{error}")),
    }
}

fn view_from_config(
    stored: Option<StoredAgentConfig>,
    has_api_key: bool,
) -> AgentConfigView {
    let provider = stored
        .as_ref()
        .and_then(|item| item.provider.clone())
        .unwrap_or_else(|| "deepseek".into());
    let base_url = stored.as_ref().map(|item| item.base_url.clone()).unwrap_or_default();
    let model = stored.as_ref().map(|item| item.model.clone()).unwrap_or_default();
    AgentConfigView {
        provider,
        configured: has_api_key && !base_url.is_empty() && !model.is_empty(),
        base_url,
        model,
        has_api_key,
    }
}

#[tauri::command]
pub fn agent_get_config(app: AppHandle) -> Result<AgentConfigView, String> {
    let stored = read_stored_config(&app)?;
    let has_api_key = read_api_key()?.is_some();
    Ok(view_from_config(stored, has_api_key))
}

#[tauri::command]
pub fn agent_save_config(
    app: AppHandle,
    input: AgentConfigInput,
) -> Result<AgentConfigView, String> {
    let provider = normalize_provider(input.provider.as_deref())?;
    let (base_url, model) = resolve_provider_config(
        provider,
        input.base_url.as_deref(),
        input.model.as_deref(),
    )?;
    let previous = read_stored_config(&app)?;
    let provider_changed = previous
        .as_ref()
        .map(|stored| stored.provider.as_deref() != Some(provider))
        .unwrap_or(false);
    let clear_api_key = input.clear_api_key.unwrap_or(false);
    let new_secret = input
        .api_key
        .as_deref()
        .map(str::trim)
        .filter(|secret| !secret.is_empty());
    if clear_api_key || (provider_changed && new_secret.is_none()) {
        credentials::delete(KEYRING_SERVICE, KEYRING_ACCOUNT, KeychainAccess::Interactive)
            .map_err(|error| format!("删除模型凭据失败：{error}"))?;
    } else if let Some(secret) = new_secret {
        if secret.len() > 4096 {
            return Err("模型 API Key 过长。".into());
        }
        credentials::write(
            KEYRING_SERVICE,
            KEYRING_ACCOUNT,
            secret,
            KeychainAccess::Interactive,
        )
        .map_err(|error| format!("保存模型凭据失败：{error}"))?;
    }
    let path = config_path(&app)?;
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("无法创建配置目录：{error}"))?;
    }
    let stored = StoredAgentConfig {
        version: 2,
        provider: Some(provider.to_string()),
        base_url,
        model,
    };
    let raw = serde_json::to_string_pretty(&stored)
        .map_err(|error| format!("序列化模型配置失败：{error}"))?;
    fs::write(&path, raw).map_err(|error| format!("保存模型配置失败：{error}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&path, fs::Permissions::from_mode(0o600));
    }
    let has_api_key = read_api_key()?.is_some();
    Ok(view_from_config(Some(stored), has_api_key))
}

#[tauri::command]
pub fn agent_cancel(request_id: String) {
    if let Ok(mut requests) = cancelled_requests().lock() {
        requests.insert(request_id);
    }
}

fn message_to_provider(message: &AgentMessage) -> Value {
    if message.role == "tool" {
        return json!({
            "role": "tool",
            "content": message.content,
            "tool_call_id": message.tool_call_id,
        });
    }
    if message.role == "assistant" {
        if let Some(calls) = message.tool_calls.as_ref().filter(|calls| !calls.is_empty()) {
            return json!({
                "role": "assistant",
                "content": if message.content.is_empty() { Value::Null } else { json!(message.content) },
                "tool_calls": calls.iter().map(|call| json!({
                    "id": call.id,
                    "type": "function",
                    "function": {
                        "name": call.name,
                        "arguments": call.arguments,
                    }
                })).collect::<Vec<_>>(),
            });
        }
    }
    json!({ "role": message.role, "content": message.content })
}

fn provider_error_message(raw: &str, status: u16) -> String {
    let parsed = serde_json::from_str::<Value>(raw).ok();
    let message = parsed.as_ref().and_then(|value| {
        value
            .pointer("/error/message")
            .and_then(Value::as_str)
            .or_else(|| value.get("error").and_then(Value::as_str))
            .or_else(|| value.get("message").and_then(Value::as_str))
    });
    message
        .map(|value| value.trim().chars().take(500).collect())
        .filter(|value: &String| !value.is_empty())
        .unwrap_or_else(|| {
            let fallback: String = raw.trim().chars().take(300).collect();
            if fallback.is_empty() {
                format!("模型提供方返回 HTTP {status}")
            } else {
                fallback
            }
        })
}

fn send_event(channel: &Channel<AgentModelEvent>, event: AgentModelEvent) -> Result<(), String> {
    channel
        .send(event)
        .map_err(|error| format!("发送模型流事件失败：{error}"))
}

fn finish_tool_calls(
    calls: &BTreeMap<usize, ToolAccumulator>,
    channel: &Channel<AgentModelEvent>,
) -> Result<(), String> {
    for (_, item) in calls {
        send_event(
            channel,
            AgentModelEvent::tool_call(AgentToolCall {
                id: if item.id.is_empty() {
                    format!("call_{}", crate::agent::now_millis())
                } else {
                    item.id.clone()
                },
                name: item.name.clone(),
                arguments: if item.arguments.is_empty() {
                    "{}".into()
                } else {
                    item.arguments.clone()
                },
            }),
        )?;
    }
    Ok(())
}

fn now_millis() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
}

fn consume_provider_chunk(
    data: &str,
    calls: &mut BTreeMap<usize, ToolAccumulator>,
    channel: &Channel<AgentModelEvent>,
    finish_reason: &mut Option<String>,
    usage: &mut Option<(Option<u64>, Option<u64>)>,
) -> Result<bool, String> {
    let trimmed = data.trim();
    if trimmed.is_empty() {
        return Ok(false);
    }
    if trimmed == "[DONE]" {
        return Ok(true);
    }
    let payload: Value = serde_json::from_str(trimmed)
        .map_err(|_| "模型提供方返回了无法解析的流式数据。".to_string())?;
    if let Some(raw_usage) = payload.get("usage") {
        *usage = Some((
            raw_usage.get("prompt_tokens").and_then(Value::as_u64),
            raw_usage.get("completion_tokens").and_then(Value::as_u64),
        ));
    }
    let Some(choice) = payload
        .get("choices")
        .and_then(Value::as_array)
        .and_then(|choices| choices.first())
    else {
        return Ok(false);
    };
    if let Some(reason) = choice.get("finish_reason").and_then(Value::as_str) {
        *finish_reason = Some(reason.to_string());
    }
    let delta = choice.get("delta").or_else(|| choice.get("message"));
    let Some(delta) = delta else {
        return Ok(false);
    };
    if let Some(content) = delta.get("content").and_then(Value::as_str) {
        if !content.is_empty() {
            send_event(channel, AgentModelEvent::text_delta(content.to_string()))?;
        }
    }
    if let Some(parts) = delta.get("tool_calls").and_then(Value::as_array) {
        for (position, part) in parts.iter().enumerate() {
            let index = part
                .get("index")
                .and_then(Value::as_u64)
                .map(|value| value as usize)
                .unwrap_or(position);
            let current = calls.entry(index).or_default();
            if let Some(id) = part.get("id").and_then(Value::as_str) {
                current.id.push_str(id);
            }
            if let Some(function) = part.get("function") {
                if let Some(name) = function.get("name").and_then(Value::as_str) {
                    current.name.push_str(name);
                }
                if let Some(arguments) = function.get("arguments").and_then(Value::as_str) {
                    current.arguments.push_str(arguments);
                }
            }
        }
    }
    Ok(false)
}

fn stream_completion(
    request: AgentModelRequest,
    config: ProviderConfig,
    channel: Channel<AgentModelEvent>,
) -> Result<(), String> {
    let client = reqwest::blocking::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|error| format!("创建模型 HTTP 客户端失败：{error}"))?;
    let tools: Vec<Value> = request
        .tools
        .iter()
        .map(|tool| {
            json!({
                "type": "function",
                "function": {
                    "name": tool.name,
                    "description": tool.description,
                    "parameters": tool.parameters,
                }
            })
        })
        .collect();
    let mut body = json!({
        "model": config.model,
        "messages": request.messages.iter().map(message_to_provider).collect::<Vec<_>>(),
        "stream": true,
    });
    if !tools.is_empty() {
        body["tools"] = json!(tools);
        body["tool_choice"] = json!("auto");
    }
    if let Some(max_tokens) = request.max_output_tokens {
        body["max_tokens"] = json!(max_tokens.clamp(64, 8192));
    }
    let response = client
        .post(format!("{}/chat/completions", config.base_url))
        .bearer_auth(config.api_key)
        .header("accept", "text/event-stream")
        .json(&body)
        .send()
        .map_err(|error| format!("连接模型提供方失败：{error}"))?;
    let status = response.status();
    if !status.is_success() {
        let raw = response.text().unwrap_or_default();
        return Err(provider_error_message(&raw, status.as_u16()));
    }
    let mut reader = BufReader::new(response);
    let mut line = String::new();
    let mut calls = BTreeMap::new();
    let mut finish_reason = None;
    let mut usage = None;
    let mut saw_done_marker = false;
    loop {
        if is_cancelled(&request.request_id) {
            break;
        }
        line.clear();
        let read = reader
            .read_line(&mut line)
            .map_err(|error| format!("读取模型数据流失败：{error}"))?;
        if read == 0 {
            break;
        }
        let trimmed = line.trim();
        let Some(data) = trimmed.strip_prefix("data:") else {
            continue;
        };
        if consume_provider_chunk(
            data,
            &mut calls,
            &channel,
            &mut finish_reason,
            &mut usage,
        )? {
            saw_done_marker = true;
            break;
        }
    }
    finish_tool_calls(&calls, &channel)?;
    if let Some((input_tokens, output_tokens)) = usage {
        send_event(&channel, AgentModelEvent::usage(input_tokens, output_tokens))?;
    }
    if !is_cancelled(&request.request_id) {
        send_event(&channel, AgentModelEvent::done(finish_reason))?;
    }
    let _ = saw_done_marker;
    Ok(())
}

#[tauri::command]
pub async fn agent_complete(
    app: AppHandle,
    request_id: String,
    mut request: AgentModelRequest,
    on_event: Channel<AgentModelEvent>,
) -> Result<(), String> {
    request.request_id = request_id;
    let stored = read_stored_config(&app)?
        .ok_or_else(|| "尚未配置教练模型，请先在设置中填写接口和模型。".to_string())?;
    let api_key = read_api_key()?
        .ok_or_else(|| "尚未配置模型 API Key，请先在设置中填写。".to_string())?;
    let config = ProviderConfig {
        base_url: stored.base_url,
        model: stored.model,
        api_key,
    };
    let channel_for_errors = on_event.clone();
    let request_id_for_task = request.request_id.clone();
    let joined = tauri::async_runtime::spawn_blocking(move || {
        let result = stream_completion(request, config, on_event);
        clear_cancelled(&request_id_for_task);
        result
    })
    .await;
    match joined {
        Ok(Ok(())) => Ok(()),
        Ok(Err(error)) => {
            let _ = send_event(&channel_for_errors, AgentModelEvent::error(error.clone()));
            Ok(())
        }
        Err(error) => {
            let message = format!("模型请求任务异常结束：{error}");
            let _ = send_event(&channel_for_errors, AgentModelEvent::error(message));
            Ok(())
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_provider_base_url() {
        assert_eq!(
            normalize_base_url("https://api.example.com/v1/").unwrap(),
            "https://api.example.com/v1"
        );
        assert!(normalize_base_url("file:///tmp/model").is_err());
        assert!(normalize_base_url("https://user:pass@example.com").is_err());
        assert!(normalize_base_url("https://example.com/v1?x=1").is_err());
    }

    #[test]
    fn resolves_deepseek_preset_from_api_key_only() {
        let (base_url, model) =
            resolve_provider_config("deepseek", None, None).unwrap();
        assert_eq!(base_url, DEEPSEEK_BASE_URL);
        assert_eq!(model, DEEPSEEK_DEFAULT_MODEL);
        assert_eq!(
            resolve_provider_config("deepseek", None, Some("deepseek-chat"))
                .unwrap()
                .1,
            DEEPSEEK_DEFAULT_MODEL
        );
        assert_eq!(
            resolve_provider_config("deepseek", None, Some("deepseek-reasoner"))
                .unwrap()
                .1,
            DEEPSEEK_PRO_MODEL
        );
        assert_eq!(
            resolve_provider_config("deepseek", None, Some(DEEPSEEK_PRO_MODEL))
                .unwrap()
                .1,
            DEEPSEEK_PRO_MODEL
        );
        assert!(normalize_provider(Some("unknown")).is_err());
        assert_eq!(
            infer_provider(None, "https://api.deepseek.com/v1").unwrap(),
            "deepseek"
        );
        assert_eq!(
            infer_provider(None, "https://api.example.com/v1").unwrap(),
            "custom"
        );
        assert_eq!(
            infer_provider(Some("custom"), "https://api.deepseek.com/v1").unwrap(),
            "custom"
        );
        assert!(infer_provider(Some("unknown"), "https://api.example.com/v1").is_err());
    }

    #[test]
    fn converts_tool_messages_for_provider() {
        let value = message_to_provider(&AgentMessage {
            role: "tool".into(),
            content: "样例通过 2/3".into(),
            tool_calls: None,
            tool_call_id: Some("call_1".into()),
        });
        assert_eq!(value["role"], "tool");
        assert_eq!(value["tool_call_id"], "call_1");
    }
}
