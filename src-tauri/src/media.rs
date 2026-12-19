use crate::runtime;
use crate::tts;
use serde::{Deserialize, Serialize};
use std::ffi::OsString;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BeatInput {
    spoken: String,
    caption: String,
    aside: String,
    #[serde(default)]
    panel_title: String,
    #[serde(default)]
    panel_lines: Vec<String>,
    #[serde(default)]
    panel_compact: bool,
}

#[derive(Deserialize)]
pub struct SceneInput {
    phase: String,
    title: String,
    subtitle: String,
    beats: Vec<BeatInput>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoAssetResult {
    topic_id: String,
    filename: String,
    size_bytes: u64,
    duration_seconds: f64,
    created_at: u64,
    has_audio: bool,
    narration_voice: String,
    audio_provider: String,
    render_version: u32,
    width: u32,
    height: u32,
}

fn unique_workdir() -> PathBuf {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    std::env::temp_dir().join(format!(
        "focuscode-video-{}-{nanos}",
        std::process::id()
    ))
}

fn safe_file_part(value: &str) -> String {
    let cleaned: String = value
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch == '-' || ch == '_' {
                ch
            } else {
                '-'
            }
        })
        .collect();
    if cleaned.is_empty() {
        "lesson".to_string()
    } else {
        cleaned
    }
}

fn run_media(
    app: &AppHandle,
    tool: &str,
    args: &[OsString],
    cwd: &Path,
) -> Result<std::process::Output, String> {
    Command::new(runtime::media_tool(app, tool))
        .args(args)
        .current_dir(cwd)
        .output()
        .map_err(|error| format!("无法执行 {tool}：{error}"))
}

fn char_units(ch: char) -> usize {
    if ch.is_ascii() {
        1
    } else {
        2
    }
}

fn text_units(text: &str) -> usize {
    text.chars().map(char_units).sum()
}

fn wrap_text(text: &str, max_units: usize) -> String {
    text.split('\n')
        .map(|paragraph| wrap_paragraph(paragraph, max_units))
        .collect::<Vec<_>>()
        .join("\n")
}

fn wrap_paragraph(text: &str, max_units: usize) -> String {
    let normalized = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut lines: Vec<String> = Vec::new();
    let mut current = String::new();
    let mut width = 0_usize;
    let mut chars = normalized.chars().peekable();
    while let Some(ch) = chars.next() {
        let mut token = String::new();
        if ch.is_ascii() && !ch.is_whitespace() {
            token.push(ch);
            while let Some(&next) = chars.peek() {
                if next.is_ascii() && !next.is_whitespace() {
                    token.push(next);
                    chars.next();
                } else {
                    break;
                }
            }
        } else {
            token.push(ch);
        }
        if token == " " {
            if !current.is_empty() && width + 1 <= max_units {
                current.push(' ');
                width += 1;
            }
            continue;
        }
        let token_width = text_units(&token);
        let is_tail_punct = matches!(
            ch,
            '，' | '。' | '；' | '：' | '、' | '！' | '？' | '）' | '」' | '』' | '】'
        );
        if current.is_empty() && is_tail_punct {
            if let Some(last) = lines.last_mut() {
                last.push_str(&token);
                continue;
            }
        }
        if width + token_width > max_units && !current.is_empty() {
            if is_tail_punct && token_width <= 2 {
                current.push_str(&token);
                lines.push(current.trim_end().to_string());
                current.clear();
                width = 0;
                continue;
            }
            lines.push(current.trim_end().to_string());
            current.clear();
            width = 0;
        }
        if token_width > max_units {
            for part in token.chars() {
                let part_width = char_units(part);
                if width + part_width > max_units && !current.is_empty() {
                    lines.push(current.trim_end().to_string());
                    current.clear();
                    width = 0;
                }
                current.push(part);
                width += part_width;
            }
            continue;
        }
        current.push_str(&token);
        width += token_width;
    }
    if !current.trim().is_empty() {
        lines.push(current.trim_end().to_string());
    }
    lines.join("\n")
}

fn probe_duration(app: &AppHandle, path: &Path, cwd: &Path) -> Result<f64, String> {
    let output = run_media(
        app,
        "ffprobe",
        &[
            OsString::from("-v"),
            OsString::from("error"),
            OsString::from("-show_entries"),
            OsString::from("format=duration"),
            OsString::from("-of"),
            OsString::from("default=noprint_wrappers=1:nokey=1"),
            OsString::from(path),
        ],
        cwd,
    )?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }
    String::from_utf8_lossy(&output.stdout)
        .trim()
        .parse::<f64>()
        .map_err(|error| format!("无法解析音频时长：{error}"))
}

fn probe_video(app: &AppHandle, path: &Path, cwd: &Path) -> Result<(u32, u32, f64), String> {
    let output = run_media(
        app,
        "ffprobe",
        &[
            OsString::from("-v"),
            OsString::from("error"),
            OsString::from("-print_format"),
            OsString::from("json"),
            OsString::from("-show_format"),
            OsString::from("-show_streams"),
            OsString::from(path),
        ],
        cwd,
    )?;
    if !output.status.success() {
        return Err(String::from_utf8_lossy(&output.stderr).to_string());
    }
    let value: serde_json::Value = serde_json::from_slice(&output.stdout)
        .map_err(|error| format!("解析视频信息失败：{error}"))?;
    let duration = value["format"]["duration"]
        .as_str()
        .and_then(|text| text.parse::<f64>().ok())
        .unwrap_or(0.0);
    let mut width = 0_u32;
    let mut height = 0_u32;
    if let Some(streams) = value["streams"].as_array() {
        for stream in streams {
            if stream["codec_type"].as_str() == Some("video") {
                width = stream["width"].as_u64().unwrap_or(0) as u32;
                height = stream["height"].as_u64().unwrap_or(0) as u32;
                break;
            }
        }
    }
    Ok((width, height, duration))
}

fn make_silence(
    app: &AppHandle,
    target: &Path,
    duration: f64,
    workdir: &Path,
) -> Result<(), String> {
    let output = run_media(
        app,
        "ffmpeg",
        &[
            OsString::from("-y"),
            OsString::from("-hide_banner"),
            OsString::from("-loglevel"),
            OsString::from("error"),
            OsString::from("-f"),
            OsString::from("lavfi"),
            OsString::from("-i"),
            OsString::from("anullsrc=r=24000:cl=mono"),
            OsString::from("-t"),
            OsString::from(format!("{duration:.2}")),
            OsString::from("-c:a"),
            OsString::from("pcm_s16le"),
            OsString::from(target),
        ],
        workdir,
    )?;
    if output.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).to_string())
    }
}

fn make_beat_audio(
    app: &AppHandle,
    raw: &Path,
    target: &Path,
    workdir: &Path,
    estimate_seconds: f64,
) -> Result<(), String> {
    let output = run_media(
        app,
        "ffmpeg",
        &[
            OsString::from("-y"),
            OsString::from("-hide_banner"),
            OsString::from("-loglevel"),
            OsString::from("error"),
            OsString::from("-i"),
            OsString::from(raw),
            OsString::from("-af"),
            OsString::from("aresample=24000,adelay=180:all=1,apad=pad_dur=0.35"),
            OsString::from("-ac"),
            OsString::from("1"),
            OsString::from("-c:a"),
            OsString::from("pcm_s16le"),
            OsString::from(target),
        ],
        workdir,
    )?;
    if output.status.success() {
        Ok(())
    } else {
        make_silence(app, target, estimate_seconds, workdir)
    }
}

fn render_frame(
    app: &AppHandle,
    workdir: &Path,
    image_name: &str,
    font_name: Option<&str>,
    phase: &str,
    scene_title: &str,
    subtitle: &str,
    caption: &str,
    aside: &str,
    complexity: &str,
    scene_index: usize,
    scene_count: usize,
    panel_title: &str,
    panel_lines: &[String],
    panel_compact: bool,
) -> Result<(), String> {
    let write = |name: &str, content: String| -> Result<(), String> {
        fs::write(workdir.join(name), content).map_err(|error| error.to_string())
    };
    let total = scene_count.max(1);
    let phase_label = format!(
        "{:02} / {:02} · {}",
        scene_index + 1,
        total,
        phase
    );
    write("phase.txt", wrap_text(&phase_label, 52))?;
    write("title.txt", wrap_text(scene_title, 40))?;
    write("subtitle.txt", wrap_text(subtitle, 88))?;
    write("caption.txt", wrap_text(caption, 36))?;
    write("aside.txt", wrap_text(aside, 104))?;
    write("footer.txt", wrap_text(complexity, 54))?;
    write("brand.txt", "FocusCode · 算法面试训练舱".to_string())?;
    write("caption_title.txt", "逐句精讲".to_string())?;
    let panel_heading = if panel_title.trim().is_empty() {
        "画面与状态"
    } else {
        panel_title.trim()
    };
    write("panel_title.txt", wrap_text(panel_heading, 36))?;
    let mut panel_content = Vec::new();
    for line in panel_lines
        .iter()
        .filter(|line| !line.trim().is_empty())
        .take(6)
    {
        let trimmed = line.trim();
        if panel_compact {
            panel_content.push(trimmed.to_string());
        } else if trimmed.starts_with('●') || trimmed.starts_with('○') {
            panel_content.push(trimmed.to_string());
        } else {
            panel_content.push(format!("· {trimmed}"));
        }
    }
    if panel_content.is_empty() {
        panel_content.push(format!("· {}", aside.trim()));
    }
    let panel_wrap = if panel_compact { 48 } else { 36 };
    write(
        "panel.txt",
        wrap_text(&panel_content.join("\n"), panel_wrap),
    )?;
    let (panel_font_size, panel_line_spacing) = if panel_compact {
        (23, 12)
    } else {
        (31, 18)
    };

    let font_option = match font_name {
        Some(name) => format!("fontfile={name}:"),
        None => "font=sans:".to_string(),
    };
    let mut boxes = Vec::new();
    let gap = 12_usize;
    let segment_width = (1728_usize.saturating_sub(gap * (total - 1))) / total;
    for index in 0..total {
        let x = 96 + index * (segment_width + gap);
        let color = if index <= scene_index {
            "0x79E1BC"
        } else {
            "0x21483E"
        };
        boxes.push(format!(
            "drawbox=x={x}:y=112:w={segment_width}:h=8:color={color}:t=fill"
        ));
    }
    boxes.extend([
        "drawbox=x=96:y=146:w=1728:h=2:color=0x1E463B:t=fill".to_string(),
        "drawbox=x=96:y=348:w=1046:h=452:color=0x0E2821:t=fill".to_string(),
        "drawbox=x=96:y=348:w=1046:h=452:color=0x2A5D50:t=3".to_string(),
        "drawbox=x=130:y=392:w=8:h=70:color=0x79E1BC:t=fill".to_string(),
        "drawbox=x=1178:y=348:w=646:h=452:color=0x0F2B24:t=fill".to_string(),
        "drawbox=x=1178:y=348:w=646:h=452:color=0x234F43:t=3".to_string(),
        "drawbox=x=96:y=828:w=1728:h=70:color=0x102A23:t=fill".to_string(),
        "drawbox=x=96:y=828:w=1728:h=70:color=0x224B40:t=2".to_string(),
        "drawbox=x=124:y=856:w=10:h=12:color=0xF5C36D:t=fill".to_string(),
    ]);
    let texts = [
        format!(
            "drawtext=textfile=phase.txt:{font_option}fontcolor=0x8FE0C0:fontsize=28:x=96:y=58"
        ),
        format!(
            "drawtext=textfile=brand.txt:{font_option}fontcolor=0x5C8175:fontsize=22:x=w-tw-96:y=62"
        ),
        format!(
            "drawtext=textfile=title.txt:{font_option}fontcolor=0xF2FBF7:fontsize=60:x=96:y=178:line_spacing=14"
        ),
        format!(
            "drawtext=textfile=subtitle.txt:{font_option}fontcolor=0xA8C8BC:fontsize=30:x=96:y=270:line_spacing=12"
        ),
        format!(
            "drawtext=textfile=caption_title.txt:{font_option}fontcolor=0x79E1BC:fontsize=24:x=164:y=394"
        ),
        format!(
            "drawtext=textfile=caption.txt:{font_option}fontcolor=0xFFFFFF:fontsize=50:x=164:y=452:line_spacing=22"
        ),
        format!(
            "drawtext=textfile=panel_title.txt:{font_option}fontcolor=0x9BD7C5:fontsize=24:x=1222:y=394"
        ),
        format!(
            "drawtext=textfile=panel.txt:{font_option}fontcolor=0xE6F4EF:fontsize={panel_font_size}:x=1222:y=452:line_spacing={panel_line_spacing}"
        ),
        format!(
            "drawtext=textfile=aside.txt:{font_option}fontcolor=0xA9C9BD:fontsize=28:x=156:y=850"
        ),
        format!(
            "drawtext=textfile=footer.txt:{font_option}fontcolor=0x6FD5B3:fontsize=26:x=96:y=972"
        ),
    ];
    let filter = format!("{},{}", boxes.join(","), texts.join(","));
    let render = |source: &str| -> Result<std::process::Output, String> {
        run_media(
            app,
            "ffmpeg",
            &[
                OsString::from("-y"),
                OsString::from("-hide_banner"),
                OsString::from("-loglevel"),
                OsString::from("error"),
                OsString::from("-f"),
                OsString::from("lavfi"),
                OsString::from("-i"),
                OsString::from(source),
                OsString::from("-vf"),
                OsString::from(&filter),
                OsString::from("-frames:v"),
                OsString::from("1"),
                OsString::from("-update"),
                OsString::from("1"),
                OsString::from(image_name),
            ],
            workdir,
        )
    };
    let gradient = "gradients=s=1920x1080:c0=0x0B201B:c1=0x12352B:c2=0x091814:nb_colors=3:x0=0:y0=0:x1=1920:y1=1080";
    let mut output = render(gradient)?;
    if !output.status.success() {
        output = render("color=c=0x0D241E:s=1920x1080")?;
    }
    if output.status.success() {
        Ok(())
    } else {
        Err(String::from_utf8_lossy(&output.stderr).to_string())
    }
}

#[tauri::command]
pub async fn render_video(
    app: AppHandle,
    topic_id: String,
    title: String,
    pattern: String,
    complexity: String,
    scenes: Vec<SceneInput>,
) -> Result<VideoAssetResult, String> {
    if scenes.is_empty() {
        return Err("没有可渲染的分镜。".to_string());
    }
    let output_dir = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("无法定位数据目录：{error}"))?
        .join("videos");
    fs::create_dir_all(&output_dir).map_err(|error| format!("创建视频目录失败：{error}"))?;
    let workdir = unique_workdir();
    fs::create_dir_all(&workdir).map_err(|error| format!("创建渲染目录失败：{error}"))?;

    let result = (|| -> Result<VideoAssetResult, String> {
        let font_path = runtime::font_file(&app);
        let font_name = if let Some(source) = font_path {
            let extension = source
                .extension()
                .and_then(|value| value.to_str())
                .unwrap_or("ttf");
            let name = format!("font.{extension}");
            fs::copy(&source, workdir.join(&name))
                .map_err(|error| format!("复制字体失败：{error}"))?;
            Some(name)
        } else {
            None
        };

        let mut image_list = String::new();
        let mut audio_list = String::new();
        let mut provider = "system".to_string();
        let mut voice = "系统语音".to_string();
        let mut audio_index = 0_usize;

        let scene_count = scenes.len();
        for (scene_index, scene) in scenes.iter().enumerate() {
            let beats = if scene.beats.is_empty() {
                vec![BeatInput {
                    spoken: scene.subtitle.clone(),
                    caption: scene.subtitle.clone(),
                    aside: String::new(),
                    panel_title: "画面与状态".to_string(),
                    panel_lines: vec![scene.subtitle.clone()],
                    panel_compact: false,
                }]
            } else {
                scene
                    .beats
                    .iter()
                    .map(|beat| BeatInput {
                        spoken: beat.spoken.clone(),
                        caption: beat.caption.clone(),
                        aside: beat.aside.clone(),
                        panel_title: beat.panel_title.clone(),
                        panel_lines: beat.panel_lines.clone(),
                        panel_compact: beat.panel_compact,
                    })
                    .collect()
            };
            for beat in beats {
                let image_name = format!("frame-{audio_index:03}.png");
                let audio_name = format!("beat-{audio_index:03}.wav");
                let estimate = (beat.caption.chars().count() as f64 / 5.2).clamp(3.2, 9.5);
                let beat_audio = match tts::synthesize(&app, &beat.spoken, &workdir, audio_index) {
                    Ok(synthesized) => {
                        provider = synthesized.provider.to_string();
                        voice = synthesized.voice;
                        make_beat_audio(
                            &app,
                            &synthesized.path,
                            &workdir.join(&audio_name),
                            &workdir,
                            estimate,
                        )?;
                        true
                    }
                    Err(_) => {
                        make_silence(
                            &app,
                            &workdir.join(&audio_name),
                            estimate + 0.4,
                            &workdir,
                        )?;
                        false
                    }
                };
                if !beat_audio {
                    provider = "system".to_string();
                    voice = "静音（未配置神经语音且系统 TTS 不可用）".to_string();
                }
                render_frame(
                    &app,
                    &workdir,
                    &image_name,
                    font_name.as_deref(),
                    &scene.phase,
                    &scene.title,
                    &scene.subtitle,
                    &beat.caption,
                    &beat.aside,
                    &format!("{title} · {pattern} · {complexity}"),
                    scene_index,
                    scene_count,
                    &beat.panel_title,
                    &beat.panel_lines,
                    beat.panel_compact,
                )?;
                let duration = probe_duration(&app, &workdir.join(&audio_name), &workdir)?;
                image_list.push_str(&format!("file '{image_name}'\nduration {duration:.3}\n"));
                audio_list.push_str(&format!("file '{audio_name}'\n"));
                audio_index += 1;
            }
        }
        if audio_index == 0 {
            return Err("没有可渲染的旁白。".to_string());
        }
        let last_image = format!("frame-{:03}.png", audio_index - 1);
        image_list.push_str(&format!("file '{last_image}'\n"));
        fs::write(workdir.join("images.txt"), image_list).map_err(|error| error.to_string())?;
        fs::write(workdir.join("audio.txt"), audio_list).map_err(|error| error.to_string())?;

        let narration = workdir.join("narration.wav");
        let audio_out = run_media(
            &app,
            "ffmpeg",
            &[
                OsString::from("-y"),
                OsString::from("-hide_banner"),
                OsString::from("-loglevel"),
                OsString::from("error"),
                OsString::from("-f"),
                OsString::from("concat"),
                OsString::from("-safe"),
                OsString::from("0"),
                OsString::from("-i"),
                OsString::from("audio.txt"),
                OsString::from("-c:a"),
                OsString::from("pcm_s16le"),
                OsString::from(&narration),
            ],
            &workdir,
        )?;
        if !audio_out.status.success() {
            return Err(format!(
                "旁白拼接失败：{}",
                String::from_utf8_lossy(&audio_out.stderr)
            ));
        }

        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_millis())
            .unwrap_or(0);
        let filename = format!("{}-{timestamp}.mp4", safe_file_part(&topic_id));
        let output_path = output_dir.join(&filename);
        let encode = run_media(
            &app,
            "ffmpeg",
            &[
                OsString::from("-y"),
                OsString::from("-hide_banner"),
                OsString::from("-loglevel"),
                OsString::from("error"),
                OsString::from("-f"),
                OsString::from("concat"),
                OsString::from("-safe"),
                OsString::from("0"),
                OsString::from("-i"),
                OsString::from("images.txt"),
                OsString::from("-f"),
                OsString::from("concat"),
                OsString::from("-safe"),
                OsString::from("0"),
                OsString::from("-i"),
                OsString::from("audio.txt"),
                OsString::from("-vf"),
                OsString::from("fps=30,format=yuv420p"),
                OsString::from("-c:v"),
                OsString::from("libx264"),
                OsString::from("-preset"),
                OsString::from("medium"),
                OsString::from("-crf"),
                OsString::from("18"),
                OsString::from("-profile:v"),
                OsString::from("high"),
                OsString::from("-level"),
                OsString::from("4.1"),
                OsString::from("-c:a"),
                OsString::from("aac"),
                OsString::from("-b:a"),
                OsString::from("192k"),
                OsString::from("-ar"),
                OsString::from("48000"),
                OsString::from("-ac"),
                OsString::from("2"),
                OsString::from("-shortest"),
                OsString::from("-movflags"),
                OsString::from("+faststart"),
                OsString::from(&output_path),
            ],
            &workdir,
        )?;
        if !encode.status.success() {
            return Err(format!(
                "视频编码失败：{}",
                String::from_utf8_lossy(&encode.stderr)
            ));
        }
        let (width, height, duration) = probe_video(&app, &output_path, &workdir)?;
        let size_bytes = fs::metadata(&output_path)
            .map_err(|error| error.to_string())?
            .len();
        let created_at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_millis() as u64)
            .unwrap_or(0);
        Ok(VideoAssetResult {
            topic_id,
            filename,
            size_bytes,
            duration_seconds: (duration * 10.0).round() / 10.0,
            created_at,
            has_audio: true,
            narration_voice: voice,
            audio_provider: provider,
            render_version: 4,
            width,
            height,
        })
    })();
    let _ = fs::remove_dir_all(&workdir);
    result
}

#[tauri::command]
pub fn video_url(app: AppHandle, filename: String) -> Result<String, String> {
    if filename.contains('/') || filename.contains('\\') || filename.contains("..") {
        return Err("视频文件名不合法。".to_string());
    }
    let path = app
        .path()
        .app_data_dir()
        .map_err(|error| format!("无法定位数据目录：{error}"))?
        .join("videos")
        .join(filename);
    if !path.exists() {
        return Err("视频文件不存在。".to_string());
    }
    Ok(path.to_string_lossy().to_string())
}
