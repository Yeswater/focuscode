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
const DEEPSEEK_OFFICIAL_NAME_FLASH: &str = "DeepSeek-V4.1-Flash";
const DEEPSEEK_OFFICIAL_NAME_PRO: &str = "DeepSeek-V4-Pro";
const DEEPSEEK_CONTEXT_WINDOW: u64 = 1_048_576;
const DEEPSEEK_MAX_OUTPUT_TOKENS: u64 = 393_216;
const MAX_AGENT_MODELS: usize = 200;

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
    reasoning: Option<String>,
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

    fn reasoning_delta(delta: String) -> Self {
        Self {
            event_type: "reasoning-delta".into(),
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
    models: Vec<AgentModelOption>,
    models_synced_at: Option<u64>,
}

#[derive(Clone, Debug, Deserialize, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AgentModelOption {
    id: String,
    name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    context_window: Option<u64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    max_output_tokens: Option<u64>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    input_modalities: Vec<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    output_modalities: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    supports_vision: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    supports_tools: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    supports_reasoning: Option<bool>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    effort_levels: Vec<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    default_effort: Option<String>,
    #[serde(default = "default_model_source")]
    source: String,
}

fn default_model_source() -> String {
    "manual".into()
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
    #[serde(default)]
    models: Vec<AgentModelOption>,
    #[serde(default)]
    models_synced_at: Option<u64>,
}

fn default_stored_version() -> u32 {
    1
}

#[derive(Debug)]
struct ProviderConfig {
    provider: String,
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

fn deepseek_preset_model(model: &str) -> Option<AgentModelOption> {
    match model {
        DEEPSEEK_DEFAULT_MODEL => Some(AgentModelOption {
            id: DEEPSEEK_DEFAULT_MODEL.into(),
            name: DEEPSEEK_OFFICIAL_NAME_FLASH.into(),
            context_window: Some(DEEPSEEK_CONTEXT_WINDOW),
            max_output_tokens: Some(DEEPSEEK_MAX_OUTPUT_TOKENS),
            input_modalities: vec!["text".into(), "image".into()],
            output_modalities: vec!["text".into()],
            supports_vision: Some(true),
            supports_tools: Some(true),
            supports_reasoning: Some(true),
            effort_levels: vec!["low".into(), "high".into(), "max".into()],
            default_effort: Some("high".into()),
            source: "official".into(),
        }),
        DEEPSEEK_PRO_MODEL => Some(AgentModelOption {
            id: DEEPSEEK_PRO_MODEL.into(),
            name: DEEPSEEK_OFFICIAL_NAME_PRO.into(),
            context_window: Some(DEEPSEEK_CONTEXT_WINDOW),
            max_output_tokens: Some(DEEPSEEK_MAX_OUTPUT_TOKENS),
            input_modalities: vec!["text".into()],
            output_modalities: vec!["text".into()],
            supports_vision: Some(false),
            supports_tools: Some(true),
            supports_reasoning: Some(true),
            effort_levels: vec!["low".into(), "high".into(), "max".into()],
            default_effort: Some("high".into()),
            source: "official".into(),
        }),
        _ => None,
    }
}

fn deepseek_preset_models() -> Vec<AgentModelOption> {
    [DEEPSEEK_DEFAULT_MODEL, DEEPSEEK_PRO_MODEL]
        .iter()
        .filter_map(|id| deepseek_preset_model(id))
        .collect()
}

fn manual_model_option(id: &str) -> AgentModelOption {
    AgentModelOption {
        id: id.to_string(),
        name: id.to_string(),
        context_window: None,
        max_output_tokens: None,
        input_modalities: Vec::new(),
        output_modalities: Vec::new(),
        supports_vision: None,
        supports_tools: None,
        supports_reasoning: None,
        effort_levels: Vec::new(),
        default_effort: None,
        source: "manual".into(),
    }
}

fn merge_model_metadata(mut model: AgentModelOption, provider: &str) -> AgentModelOption {
    if provider != "deepseek" {
        return model;
    }
    let Some(preset) = deepseek_preset_model(&model.id) else {
        return model;
    };
    if model.name.trim().is_empty() || model.name == model.id {
        model.name = preset.name;
    }
    if model.context_window.is_none() {
        model.context_window = preset.context_window;
    }
    if model.max_output_tokens.is_none() {
        model.max_output_tokens = preset.max_output_tokens;
    }
    if model.input_modalities.is_empty() {
        model.input_modalities = preset.input_modalities;
    }
    if model.output_modalities.is_empty() {
        model.output_modalities = preset.output_modalities;
    }
    if model.supports_vision.is_none() {
        model.supports_vision = preset.supports_vision;
    }
    if model.supports_tools.is_none() {
        model.supports_tools = preset.supports_tools;
    }
    if model.supports_reasoning.is_none() {
        model.supports_reasoning = preset.supports_reasoning;
    }
    if model.effort_levels.is_empty() {
        model.effort_levels = preset.effort_levels;
    }
    if model.default_effort.is_none() {
        model.default_effort = preset.default_effort;
    }
    model
}

fn ensure_model_catalog(
    provider: &str,
    models: Vec<AgentModelOption>,
    current_model: &str,
) -> Vec<AgentModelOption> {
    let mut seen = HashSet::new();
    let mut catalog: Vec<AgentModelOption> = models
        .into_iter()
        .map(|model| merge_model_metadata(model, provider))
        .filter(|model| !model.id.trim().is_empty() && seen.insert(model.id.clone()))
        .take(MAX_AGENT_MODELS)
        .collect();
    if catalog.is_empty() && provider == "deepseek" {
        catalog = deepseek_preset_models();
    }
    if !current_model.is_empty() && !catalog.iter().any(|model| model.id == current_model) {
        catalog.insert(0, manual_model_option(current_model));
    }
    catalog
}

fn first_field<'a>(value: &'a Value, keys: &[&str]) -> Option<&'a Value> {
    keys.iter().find_map(|key| value.get(*key))
}

fn json_string(value: Option<&Value>) -> Option<String> {
    value
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(ToString::to_string)
}

fn json_u64(value: Option<&Value>) -> Option<u64> {
    value.and_then(Value::as_u64).filter(|value| *value > 0)
}

fn json_bool(value: Option<&Value>) -> Option<bool> {
    value.and_then(Value::as_bool)
}

fn json_string_list(value: Option<&Value>) -> Vec<String> {
    let mut result: Vec<String> = Vec::new();
    if let Some(items) = value.and_then(Value::as_array) {
        for item in items {
            let Some(text) = item.as_str().map(str::trim).filter(|text| !text.is_empty()) else {
                continue;
            };
            if !result.iter().any(|current| current.as_str() == text) {
                result.push(text.to_string());
            }
        }
    }
    result
}

fn parse_provider_models(payload: &Value, provider: &str) -> Result<Vec<AgentModelOption>, String> {
    let items = payload
        .as_array()
        .or_else(|| first_field(payload, &["data", "models"]).and_then(Value::as_array))
        .ok_or_else(|| "模型提供方未返回任何可用模型。".to_string())?;
    let mut seen = HashSet::new();
    let mut models = Vec::new();
    for item in items {
        if let Some(id) = item.as_str().map(str::trim).filter(|id| !id.is_empty()) {
            let preset = if provider == "deepseek" {
                deepseek_preset_model(id)
            } else {
                None
            };
            let mut model = preset.unwrap_or_else(|| manual_model_option(id));
            model.source = if provider == "deepseek" && model.source == "official" {
                "official".into()
            } else {
                "discovered".into()
            };
            if seen.insert(model.id.clone()) {
                models.push(model);
                if models.len() >= MAX_AGENT_MODELS {
                    break;
                }
            }
            continue;
        }
        let Some(id) = json_string(item.get("id")).filter(|id| id.chars().count() <= 200) else {
            continue;
        };
        if !seen.insert(id.clone()) {
            continue;
        }
        let preset = if provider == "deepseek" {
            deepseek_preset_model(&id)
        } else {
            None
        };
        let name = json_string(item.get("name"))
            .or_else(|| preset.as_ref().map(|model| model.name.clone()))
            .unwrap_or_else(|| id.clone());
        let context_window = json_u64(first_field(
            item,
            &["context_window", "contextWindow", "context_length", "contextLength"],
        ))
        .or_else(|| preset.as_ref().and_then(|model| model.context_window));
        let max_output_tokens = json_u64(first_field(
            item,
            &["max_output_tokens", "maxOutputTokens", "max_tokens", "maxTokens"],
        ))
        .or_else(|| preset.as_ref().and_then(|model| model.max_output_tokens));
        let api_input_modalities = json_string_list(
            first_field(item, &["input_modalities", "inputModalities"])
                .or_else(|| item.get("modalities").and_then(|value| value.get("input"))),
        );
        let mut input_modalities = api_input_modalities.clone();
        if input_modalities.is_empty() {
            if let Some(model) = &preset {
                input_modalities = model.input_modalities.clone();
            }
        }
        let mut output_modalities = json_string_list(
            first_field(item, &["output_modalities", "outputModalities"])
                .or_else(|| item.get("modalities").and_then(|value| value.get("output"))),
        );
        if output_modalities.is_empty() {
            if let Some(model) = &preset {
                output_modalities = model.output_modalities.clone();
            }
        }
        let effort = item.get("effort");
        let api_effort_levels = json_string_list(
            effort
                .and_then(|value| first_field(value, &["supported_levels", "supportedLevels"]))
                .or_else(|| {
                    first_field(
                        item,
                        &[
                            "effort_levels",
                            "effortLevels",
                            "supported_effort_levels",
                            "supportedEffortLevels",
                        ],
                    )
                }),
        );
        let mut effort_levels = api_effort_levels.clone();
        if effort_levels.is_empty() {
            if let Some(model) = &preset {
                effort_levels = model.effort_levels.clone();
            }
        }
        let default_effort = json_string(
            effort
                .and_then(|value| first_field(value, &["default_level", "defaultLevel"]))
                .or_else(|| first_field(item, &["default_effort", "defaultEffort"])),
        )
        .or_else(|| preset.as_ref().and_then(|model| model.default_effort.clone()));
        let supports_vision = json_bool(first_field(
            item,
            &["supports_vision", "supportsVision"],
        ))
        .or_else(|| {
            if api_input_modalities.is_empty() {
                None
            } else {
                Some(
                    api_input_modalities
                        .iter()
                        .any(|modality| modality.eq_ignore_ascii_case("image")),
                )
            }
        })
        .or_else(|| preset.as_ref().and_then(|model| model.supports_vision));
        let capabilities = item.get("capabilities");
        let supports_tools = json_bool(first_field(
            item,
            &["supports_tools", "supportsTools"],
        ))
        .or_else(|| {
            capabilities.and_then(|value| {
                json_bool(first_field(value, &["tool_calls", "toolCalls"]))
            })
        })
        .or_else(|| preset.as_ref().and_then(|model| model.supports_tools));
        let supports_reasoning = json_bool(first_field(
            item,
            &["supports_reasoning", "supportsReasoning"],
        ))
        .or_else(|| {
            if api_effort_levels.is_empty() {
                None
            } else {
                Some(true)
            }
        })
        .or_else(|| preset.as_ref().and_then(|model| model.supports_reasoning));
        let source = if provider == "deepseek" && preset.is_some() {
            "official".into()
        } else {
            "discovered".into()
        };
        models.push(AgentModelOption {
            id,
            name,
            context_window,
            max_output_tokens,
            input_modalities,
            output_modalities,
            supports_vision,
            supports_tools,
            supports_reasoning,
            effort_levels,
            default_effort,
            source,
        });
        if models.len() >= MAX_AGENT_MODELS {
            break;
        }
    }
    if models.is_empty() {
        return Err("模型提供方未返回任何可用模型。".into());
    }
    Ok(models)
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
            normalize_deepseek_model(model),
        ));
    }
    let base_url = normalize_base_url(base_url.unwrap_or(""))?;
    let model = normalize_model(model.unwrap_or(""))?;
    Ok((base_url, model))
}

fn normalize_deepseek_model(raw: Option<&str>) -> String {
    let Some(model) = raw.map(str::trim).filter(|model| !model.is_empty()) else {
        return DEEPSEEK_DEFAULT_MODEL.to_string();
    };
    match model.to_ascii_lowercase().as_str() {
        DEEPSEEK_PRO_MODEL | "deepseek-pro" | "deepseek-reasoner" => {
            DEEPSEEK_PRO_MODEL.to_string()
        }
        DEEPSEEK_DEFAULT_MODEL
        | "deepseek-chat"
        | "deepseek-v4-flash"
        | "deepseek-v4-flash-vision-exp" => DEEPSEEK_DEFAULT_MODEL.to_string(),
        _ => model.to_string(),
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
    let models = ensure_model_catalog(&provider, parsed.models, &model);
    Ok(Some(StoredAgentConfig {
        version: 3,
        provider: Some(provider),
        base_url,
        model,
        models,
        models_synced_at: parsed.models_synced_at,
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
    let models = ensure_model_catalog(
        &provider,
        stored
            .as_ref()
            .map(|item| item.models.clone())
            .unwrap_or_default(),
        &model,
    );
    let models_synced_at = stored.as_ref().and_then(|item| item.models_synced_at);
    AgentConfigView {
        provider,
        configured: has_api_key && !base_url.is_empty() && !model.is_empty(),
        base_url,
        model,
        has_api_key,
        models,
        models_synced_at,
    }
}

fn write_stored_config(path: &std::path::Path, stored: &StoredAgentConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|error| format!("无法创建配置目录：{error}"))?;
    }
    let raw = serde_json::to_string_pretty(stored)
        .map_err(|error| format!("序列化模型配置失败：{error}"))?;
    fs::write(path, raw).map_err(|error| format!("保存模型配置失败：{error}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(path, fs::Permissions::from_mode(0o600));
    }
    Ok(())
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
    let keep_catalog = previous
        .as_ref()
        .map(|stored| stored.provider.as_deref() == Some(provider))
        .unwrap_or(false)
        && !clear_api_key;
    let existing_models = if keep_catalog {
        previous
            .as_ref()
            .map(|stored| stored.models.clone())
            .unwrap_or_default()
    } else {
        Vec::new()
    };
    let models_synced_at = if keep_catalog {
        previous.as_ref().and_then(|stored| stored.models_synced_at)
    } else {
        None
    };
    let models = ensure_model_catalog(provider, existing_models, &model);
    let stored = StoredAgentConfig {
        version: 3,
        provider: Some(provider.to_string()),
        base_url,
        model,
        models,
        models_synced_at,
    };
    write_stored_config(&path, &stored)?;
    let has_api_key = read_api_key()?.is_some();
    Ok(view_from_config(Some(stored), has_api_key))
}

#[tauri::command]
pub fn agent_discover_models(app: AppHandle) -> Result<AgentConfigView, String> {
    let stored = read_stored_config(&app)?
        .ok_or_else(|| "尚未配置模型 Provider。".to_string())?;
    let api_key = read_api_key()?
        .ok_or_else(|| "请先保存模型 API Key，再自动获取模型列表。".to_string())?;
    let provider = stored
        .provider
        .clone()
        .unwrap_or_else(|| "deepseek".into());
    let client = reqwest::blocking::Client::builder()
        .connect_timeout(Duration::from_secs(8))
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| format!("创建模型 HTTP 客户端失败：{error}"))?;
    let response = client
        .get(format!("{}/models", stored.base_url))
        .bearer_auth(&api_key)
        .header("accept", "application/json")
        .send()
        .map_err(|_| "连接模型提供方失败，无法获取模型列表。".to_string())?;
    let status = response.status();
    let raw = response.text().unwrap_or_default();
    if !status.is_success() {
        if status.as_u16() == 401 || status.as_u16() == 403 {
            return Err("API Key 无效或无权读取模型列表。".into());
        }
        return Err(provider_error_message(&raw, status.as_u16()));
    }
    let payload: Value = serde_json::from_str(&raw)
        .map_err(|_| "模型提供方返回的模型列表不是有效 JSON。".to_string())?;
    let models = parse_provider_models(&payload, &provider)?;
    let updated = StoredAgentConfig {
        version: 3,
        provider: Some(provider),
        base_url: stored.base_url,
        model: stored.model,
        models,
        models_synced_at: Some(now_millis() as u64),
    };
    let path = config_path(&app)?;
    write_stored_config(&path, &updated)?;
    let has_api_key = read_api_key()?.is_some();
    Ok(view_from_config(Some(updated), has_api_key))
}

#[tauri::command]
pub fn agent_cancel(request_id: String) {
    if let Ok(mut requests) = cancelled_requests().lock() {
        requests.insert(request_id);
    }
}

fn message_to_provider(message: &AgentMessage, include_reasoning: bool) -> Value {
    if message.role == "tool" {
        return json!({
            "role": "tool",
            "content": message.content,
            "tool_call_id": message.tool_call_id,
        });
    }
    if message.role == "assistant" {
        let mut payload = if let Some(calls) = message.tool_calls.as_ref().filter(|calls| !calls.is_empty()) {
            json!({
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
            })
        } else {
            json!({ "role": "assistant", "content": message.content })
        };
        if include_reasoning || message.reasoning.is_some() {
            payload["reasoning_content"] = json!(message.reasoning.as_deref().unwrap_or(""));
        }
        return payload;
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

fn delta_reasoning_text(delta: &Value) -> Option<&str> {
    delta.get("reasoning_content").and_then(Value::as_str).or_else(|| {
        delta.get("reasoning").and_then(|value| {
            value
                .as_str()
                .or_else(|| value.get("content").and_then(Value::as_str))
        })
    })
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
    if let Some(error) = payload.get("error").filter(|value| !value.is_null()) {
        let message = error
            .get("message")
            .and_then(Value::as_str)
            .or_else(|| error.as_str())
            .map(str::trim)
            .filter(|value| !value.is_empty())
            .unwrap_or("模型提供方返回错误。");
        return Err(message.chars().take(500).collect());
    }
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
    if let Some(reasoning) = delta_reasoning_text(delta) {
        if !reasoning.is_empty() {
            send_event(
                channel,
                AgentModelEvent::reasoning_delta(reasoning.to_string()),
            )?;
        }
    }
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
        .timeout(Duration::from_secs(300))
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
    let include_reasoning = config.provider == "deepseek";
    let mut body = json!({
        "model": config.model,
        "messages": request
            .messages
            .iter()
            .map(|message| message_to_provider(message, include_reasoning))
            .collect::<Vec<_>>(),
        "stream": true,
    });
    if !tools.is_empty() {
        body["tools"] = json!(tools);
        body["tool_choice"] = json!("auto");
    }
    if let Some(max_tokens) = request.max_output_tokens {
        body["max_tokens"] = json!(max_tokens.clamp(64, 393_216));
    }
    let response = client
        .post(format!("{}/chat/completions", config.base_url))
        .bearer_auth(config.api_key)
        .header("accept", "text/event-stream")
        .json(&body)
        .send()
        .map_err(|error| {
            if error.is_timeout() {
                "连接模型提供方超时，请检查网络后重试。".to_string()
            } else {
                format!("连接模型提供方失败：{error}")
            }
        })?;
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
            .map_err(|error| {
                if error.kind() == std::io::ErrorKind::TimedOut {
                    "读取模型数据流超时，请重试。".to_string()
                } else {
                    format!("读取模型数据流失败：{error}")
                }
            })?;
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
    if is_cancelled(&request.request_id) {
        return Ok(());
    }
    if !saw_done_marker && finish_reason.is_none() {
        return Err("模型数据流意外中断，请重试。".into());
    }
    finish_tool_calls(&calls, &channel)?;
    if let Some((input_tokens, output_tokens)) = usage {
        send_event(&channel, AgentModelEvent::usage(input_tokens, output_tokens))?;
    }
    send_event(&channel, AgentModelEvent::done(finish_reason))?;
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
        provider: infer_provider(stored.provider.as_deref(), &stored.base_url)
            .unwrap_or_else(|_| "deepseek".into()),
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
        assert_eq!(
            resolve_provider_config("deepseek", None, Some("deepseek-next"))
                .unwrap()
                .1,
            "deepseek-next"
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
    fn parses_provider_model_metadata_and_keeps_discovered_models() {
        let payload = json!({
            "data": [
                {
                    "id": "deepseek-flash",
                    "name": "DeepSeek-V4.1-Flash",
                    "context_window": 1048576,
                    "max_output_tokens": 393216,
                    "input_modalities": ["text", "image"],
                    "effort": {
                        "supported_levels": ["low", "high", "max"],
                        "default_level": "high"
                    }
                },
                {
                    "id": "deepseek-v5-preview",
                    "name": "DeepSeek-V5-Preview",
                    "context_window": 2000000,
                    "input_modalities": ["text"],
                    "effort": { "supported_levels": ["high"] }
                }
            ]
        });
        let models = parse_provider_models(&payload, "deepseek").unwrap();
        assert_eq!(models.len(), 2);
        assert_eq!(models[0].supports_vision, Some(true));
        assert_eq!(models[0].supports_tools, Some(true));
        assert_eq!(models[0].context_window, Some(DEEPSEEK_CONTEXT_WINDOW));
        assert_eq!(models[0].source, "official");
        assert_eq!(models[1].id, "deepseek-v5-preview");
        assert_eq!(models[1].supports_vision, Some(false));
        assert_eq!(models[1].source, "discovered");
    }

    #[test]
    fn converts_tool_messages_for_provider() {
        let value = message_to_provider(
            &AgentMessage {
                role: "tool".into(),
                content: "样例通过 2/3".into(),
                tool_calls: None,
                reasoning: None,
                tool_call_id: Some("call_1".into()),
            },
            false,
        );
        assert_eq!(value["role"], "tool");
        assert_eq!(value["tool_call_id"], "call_1");
    }

    #[test]
    fn passes_reasoning_content_back_to_deepseek() {
        let value = message_to_provider(
            &AgentMessage {
                role: "assistant".into(),
                content: "".into(),
                tool_calls: Some(vec![AgentToolCall {
                    id: "call_1".into(),
                    name: "read_problem_section".into(),
                    arguments: r#"{"section":"prompt"}"#.into(),
                }]),
                reasoning: Some("先读取题面。".into()),
                tool_call_id: None,
            },
            true,
        );
        assert_eq!(value["reasoning_content"], "先读取题面。");
        assert_eq!(value["tool_calls"][0]["function"]["name"], "read_problem_section");

        let legacy = message_to_provider(
            &AgentMessage {
                role: "assistant".into(),
                content: "旧消息".into(),
                tool_calls: None,
                reasoning: None,
                tool_call_id: None,
            },
            true,
        );
        assert_eq!(legacy["reasoning_content"], "");
    }

    #[test]
    fn extracts_reasoning_delta_fields() {
        assert_eq!(
            delta_reasoning_text(&json!({ "reasoning_content": "思考" })),
            Some("思考")
        );
        assert_eq!(
            delta_reasoning_text(&json!({ "reasoning": { "content": "推理" } })),
            Some("推理")
        );
        assert_eq!(delta_reasoning_text(&json!({ "content": "正文" })), None);
    }

    #[test]
    fn streams_reasoning_and_replays_it_over_http() {
        use std::io::{Read, Write};
        use std::net::TcpListener;
        use std::sync::Arc;
        use tauri::ipc::InvokeResponseBody;

        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let address = listener.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let mut request_bytes = Vec::new();
            let mut buffer = [0u8; 4096];
            let header_end;
            let mut content_length = 0usize;
            loop {
                let read = stream.read(&mut buffer).unwrap();
                if read == 0 {
                    header_end = request_bytes.len();
                    break;
                }
                request_bytes.extend_from_slice(&buffer[..read]);
                if let Some(position) = request_bytes
                    .windows(4)
                    .position(|window| window == b"\r\n\r\n")
                {
                    header_end = position + 4;
                    let headers = String::from_utf8_lossy(&request_bytes[..position]);
                    for line in headers.lines() {
                        if let Some(value) = line
                            .to_ascii_lowercase()
                            .strip_prefix("content-length:")
                        {
                            content_length = value.trim().parse().unwrap_or(0);
                        }
                    }
                    break;
                }
            }
            while request_bytes.len() < header_end + content_length {
                let read = stream.read(&mut buffer).unwrap();
                if read == 0 {
                    break;
                }
                request_bytes.extend_from_slice(&buffer[..read]);
            }
            let body = String::from_utf8_lossy(&request_bytes[header_end..]).to_string();
            let response = concat!(
                "HTTP/1.1 200 OK\r\n",
                "Content-Type: text/event-stream\r\n",
                "Connection: close\r\n",
                "\r\n",
                "data: {\"choices\":[{\"delta\":{\"reasoning_content\":\"先思考。\"},\"finish_reason\":null}]}\n\n",
                "data: {\"choices\":[{\"delta\":{\"content\":\"答案。\"},\"finish_reason\":\"stop\"}]}\n\n",
                "data: [DONE]\n\n"
            );
            stream.write_all(response.as_bytes()).unwrap();
            body
        });

        let events: Arc<Mutex<Vec<Value>>> = Arc::new(Mutex::new(Vec::new()));
        let sink = events.clone();
        let channel = Channel::new(move |body| {
            if let InvokeResponseBody::Json(text) = body {
                sink.lock()
                    .unwrap()
                    .push(serde_json::from_str::<Value>(&text).unwrap());
            }
            Ok(())
        });
        let request = AgentModelRequest {
            request_id: "stream-request-1".into(),
            messages: vec![
                AgentMessage {
                    role: "user".into(),
                    content: "解释这题".into(),
                    tool_calls: None,
                    reasoning: None,
                    tool_call_id: None,
                },
                AgentMessage {
                    role: "assistant".into(),
                    content: String::new(),
                    tool_calls: Some(vec![AgentToolCall {
                        id: "call_1".into(),
                        name: "read_problem_section".into(),
                        arguments: r#"{"section":"prompt"}"#.into(),
                    }]),
                    reasoning: Some("先确认题目在问什么。".into()),
                    tool_call_id: None,
                },
                AgentMessage {
                    role: "tool".into(),
                    content: "题面内容".into(),
                    tool_calls: None,
                    reasoning: None,
                    tool_call_id: Some("call_1".into()),
                },
            ],
            tools: vec![AgentToolDefinition {
                name: "read_problem_section".into(),
                description: "读取题面".into(),
                parameters: json!({ "type": "object", "properties": {} }),
            }],
            max_output_tokens: Some(8192),
        };
        let config = ProviderConfig {
            provider: "deepseek".into(),
            base_url: format!("http://{address}/v1"),
            model: "deepseek-flash".into(),
            api_key: "test-key".into(),
        };
        stream_completion(request, config, channel).unwrap();
        let captured = server.join().unwrap();
        let payload: Value = serde_json::from_str(&captured).unwrap();
        assert_eq!(
            payload["messages"][1]["reasoning_content"],
            "先确认题目在问什么。"
        );
        let recorded = events.lock().unwrap();
        assert!(recorded.iter().any(|event| {
            event["type"] == "reasoning-delta" && event["delta"] == "先思考。"
        }));
        assert!(recorded.iter().any(|event| {
            event["type"] == "text-delta" && event["delta"] == "答案。"
        }));
        assert_eq!(recorded.last().unwrap()["type"], "done");
        assert_eq!(recorded.last().unwrap()["reason"], "stop");
    }
}
