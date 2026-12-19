mod agent;
mod auth;
mod credentials;
mod java;
mod leetcode;
mod links;
mod media;
mod nowcoder;
mod runtime;
mod storage;
mod tts;

pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            // 主窗口声明为 create: false，在这里创建以便挂上外链处理器。
            if let Some(config) = app
                .config()
                .app
                .windows
                .iter()
                .find(|window| window.label == "main")
            {
                links::build_main_window(app.handle(), config)?;
            }
            nowcoder::cleanup_legacy_credentials(app.handle());
            if let Err(error) = auth::start_local_service(app.handle()) {
                eprintln!("FocusCode 本机认证服务未启动：{error}");
            }
            let _ = std::thread::Builder::new()
                .name("focuscode-legacy-auth-migration".into())
                .spawn(auth::migrate_legacy_from_current_dir);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            agent::agent_get_config,
            agent::agent_save_config,
            agent::agent_discover_models,
            agent::agent_complete,
            agent::agent_cancel,
            storage::load_area,
            storage::load_document,
            storage::save_document,
            storage::delete_document,
            storage::clear_cache,
            storage::reset_learning_recovery,
            storage::load_legacy_snapshot,
            java::judge_java,
            leetcode::leetcode_account,
            leetcode::leetcode_restore_session,
            leetcode::leetcode_begin_login,
            leetcode::leetcode_login_state,
            leetcode::leetcode_cancel_login,
            leetcode::leetcode_logout,
            leetcode::leetcode_graphql,
            leetcode::leetcode_rest,
            nowcoder::nowcoder_account,
            nowcoder::nowcoder_restore_session,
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
