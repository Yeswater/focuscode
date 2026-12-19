use reqwest::blocking::Client;
use serde_json::json;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Duration;
use tauri::AppHandle;

pub struct TtsOutput {
    pub path: PathBuf,
    pub provider: &'static str,
    pub voice: String,
}

fn xml_escape(value: &str) -> String {
    value
        .replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}

fn client() -> Result<Client, String> {
    Client::builder()
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|error| format!("初始化 TTS 客户端失败：{error}"))
}

fn synthesize_azure(text: &str, target: &Path) -> Result<TtsOutput, String> {
    let key = env::var("AZURE_SPEECH_KEY")
        .or_else(|_| env::var("AZURE_TTS_KEY"))
        .map_err(|_| "未配置 AZURE_SPEECH_KEY".to_string())?;
    let region = env::var("AZURE_SPEECH_REGION")
        .or_else(|_| env::var("AZURE_TTS_REGION"))
        .map_err(|_| "未配置 AZURE_SPEECH_REGION".to_string())?;
    let voice = env::var("FOCUSCODE_TTS_VOICE")
        .unwrap_or_else(|_| "zh-CN-XiaoxiaoNeural".to_string());
    let endpoint = format!("https://{region}.tts.speech.microsoft.com/cognitiveservices/v1");
    let ssml = format!(
        "<speak version='1.0' xml:lang='zh-CN'><voice name='{}'>{}</voice></speak>",
        xml_escape(&voice),
        xml_escape(text)
    );
    let response = client()?
        .post(endpoint)
        .header("Ocp-Apim-Subscription-Key", key)
        .header("Content-Type", "application/ssml+xml")
        .header(
            "X-Microsoft-OutputFormat",
            "riff-24khz-16bit-mono-pcm",
        )
        .body(ssml)
        .send()
        .map_err(|error| format!("Azure TTS 请求失败：{error}"))?;
    if !response.status().is_success() {
        return Err(format!("Azure TTS 返回 HTTP {}", response.status()));
    }
    let bytes = response
        .bytes()
        .map_err(|error| format!("读取 Azure TTS 音频失败：{error}"))?;
    fs::write(target, &bytes).map_err(|error| format!("写入 TTS 音频失败：{error}"))?;
    Ok(TtsOutput {
        path: target.to_path_buf(),
        provider: "azure",
        voice,
    })
}

fn synthesize_openai(text: &str, target: &Path) -> Result<TtsOutput, String> {
    let key = env::var("OPENAI_API_KEY")
        .or_else(|_| env::var("FOCUSCODE_TTS_API_KEY"))
        .map_err(|_| "未配置 OPENAI_API_KEY".to_string())?;
    let base = env::var("OPENAI_BASE_URL").unwrap_or_else(|_| "https://api.openai.com/v1".to_string());
    let endpoint = format!("{}/audio/speech", base.trim_end_matches('/'));
    let model =
        env::var("FOCUSCODE_TTS_MODEL").unwrap_or_else(|_| "gpt-4o-mini-tts".to_string());
    let voice = env::var("FOCUSCODE_TTS_VOICE").unwrap_or_else(|_| "alloy".to_string());
    let response = client()?
        .post(endpoint)
        .bearer_auth(key)
        .json(&json!({
            "model": model,
            "voice": voice,
            "input": text,
            "response_format": "wav"
        }))
        .send()
        .map_err(|error| format!("OpenAI TTS 请求失败：{error}"))?;
    if !response.status().is_success() {
        return Err(format!("OpenAI TTS 返回 HTTP {}", response.status()));
    }
    let bytes = response
        .bytes()
        .map_err(|error| format!("读取 OpenAI TTS 音频失败：{error}"))?;
    fs::write(target, &bytes).map_err(|error| format!("写入 TTS 音频失败：{error}"))?;
    Ok(TtsOutput {
        path: target.to_path_buf(),
        provider: "openai",
        voice,
    })
}

fn synthesize_macos(text: &str, workdir: &Path, index: usize) -> Result<TtsOutput, String> {
    let target = workdir.join(format!("tts-{index}-system.aiff"));
    let attempts: [Vec<&str>; 2] = [
        vec!["-v", "Tingting", "-o"],
        vec!["-o"],
    ];
    for args in attempts {
        let mut command = Command::new("say");
        command.current_dir(workdir).args(&args);
        command.arg(&target).arg(text);
        let status = command.status();
        if let Ok(result) = status {
            if result.success() && target.exists() {
                return Ok(TtsOutput {
                    path: target,
                    provider: "system",
                    voice: "macOS Tingting".to_string(),
                });
            }
        }
    }
    Err("macOS say 合成失败".to_string())
}

fn synthesize_windows(text: &str, workdir: &Path, index: usize) -> Result<TtsOutput, String> {
    let target = workdir.join(format!("tts-{index}-system.wav"));
    let text_file = workdir.join(format!("tts-{index}-text.txt"));
    let script_file = workdir.join(format!("tts-{index}.ps1"));
    fs::write(&text_file, text).map_err(|error| format!("写入 TTS 文本失败：{error}"))?;
    let script = format!(
        "Add-Type -AssemblyName System.Speech\n$s = New-Object System.Speech.Synthesis.SpeechSynthesizer\n$s.SetOutputToWaveFile('{target}')\n$text = Get-Content -Raw -Encoding UTF8 '{text}'\n$s.Speak($text)\n$s.Dispose()\n",
        target = target.display(),
        text = text_file.display()
    );
    fs::write(&script_file, script).map_err(|error| format!("写入 PowerShell 脚本失败：{error}"))?;
    let status = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
        ])
        .arg(&script_file)
        .current_dir(workdir)
        .status()
        .map_err(|error| format!("启动 PowerShell TTS 失败：{error}"))?;
    if status.success() && target.exists() {
        Ok(TtsOutput {
            path: target,
            provider: "system",
            voice: "Windows 系统中文语音".to_string(),
        })
    } else {
        Err("Windows 系统语音合成失败".to_string())
    }
}

fn synthesize_linux(text: &str, workdir: &Path, index: usize) -> Result<TtsOutput, String> {
    let target = workdir.join(format!("tts-{index}-system.wav"));
    for program in ["espeak-ng", "espeak"] {
        let status = Command::new(program)
            .args(["-v", "zh", "-w"])
            .arg(&target)
            .arg(text)
            .current_dir(workdir)
            .status();
        if let Ok(result) = status {
            if result.success() && target.exists() {
                return Ok(TtsOutput {
                    path: target,
                    provider: "system",
                    voice: format!("{program} zh"),
                });
            }
        }
    }
    Err("未找到 espeak-ng/espeak".to_string())
}

pub fn synthesize(
    _app: &AppHandle,
    text: &str,
    workdir: &Path,
    index: usize,
) -> Result<TtsOutput, String> {
    let content = text.trim();
    if content.is_empty() {
        return Err("旁白文本为空".to_string());
    }
    let has_azure = (env::var("AZURE_SPEECH_KEY").is_ok() || env::var("AZURE_TTS_KEY").is_ok())
        && (env::var("AZURE_SPEECH_REGION").is_ok() || env::var("AZURE_TTS_REGION").is_ok());
    if has_azure {
        let target = workdir.join(format!("tts-{index}-azure.wav"));
        if let Ok(output) = synthesize_azure(content, &target) {
            return Ok(output);
        }
    }
    if env::var("OPENAI_API_KEY").is_ok() || env::var("FOCUSCODE_TTS_API_KEY").is_ok() {
        let target = workdir.join(format!("tts-{index}-openai.wav"));
        if let Ok(output) = synthesize_openai(content, &target) {
            return Ok(output);
        }
    }
    if cfg!(target_os = "macos") {
        return synthesize_macos(content, workdir, index);
    }
    if cfg!(windows) {
        return synthesize_windows(content, workdir, index);
    }
    synthesize_linux(content, workdir, index)
}
