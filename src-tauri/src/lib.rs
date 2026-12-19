mod java;
mod leetcode;
mod media;
mod nowcoder;
mod runtime;
mod storage;
mod tts;

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            nowcoder::cleanup_legacy_credentials(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            storage::load_snapshot,
            storage::save_snapshot,
            java::judge_java,
            leetcode::leetcode_account,
            leetcode::leetcode_begin_login,
            leetcode::leetcode_login_state,
            leetcode::leetcode_cancel_login,
            leetcode::leetcode_logout,
            leetcode::leetcode_graphql,
            leetcode::leetcode_rest,
            nowcoder::nowcoder_account,
            nowcoder::nowcoder_begin_login,
            nowcoder::nowcoder_login_state,
            nowcoder::nowcoder_cancel_login,
            nowcoder::nowcoder_logout,
            nowcoder::nowcoder_read,
            nowcoder::nowcoder_judge,
            nowcoder::nowcoder_set_favorite,
            media::render_video,
            media::video_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running FocusCode desktop application");
}
