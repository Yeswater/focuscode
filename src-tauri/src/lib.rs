mod java;
mod leetcode;
mod media;
mod runtime;
mod storage;
mod tts;

pub fn run() {
    tauri::Builder::default()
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
            media::render_video,
            media::video_url,
        ])
        .run(tauri::generate_context!())
        .expect("error while running FocusCode desktop application");
}
