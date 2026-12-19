use keyring::{Entry, Error as KeyringError};
use serde::{Deserialize, Serialize};
use std::env;
use std::fmt;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Mutex, OnceLock};
use std::time::{SystemTime, UNIX_EPOCH};

const STORE_VERSION: u32 = 1;
const CREDENTIALS_DIRECTORY: &str = "credentials";
const LEETCODE_SERVICE: &str = "com.focuscode.desktop.leetcode";
const NOWCODER_SERVICE: &str = "com.focuscode.desktop.nowcoder";
const AGENT_SERVICE: &str = "com.focuscode.agent";

static TEMP_FILE_COUNTER: AtomicU64 = AtomicU64::new(0);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum KeychainAccess {
    Background,
    Interactive,
}

#[derive(Debug)]
pub enum CredentialError {
    NoEntry,
    AuthorizationRequired,
    Failure(String),
}

impl fmt::Display for CredentialError {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NoEntry => write!(formatter, "未找到已保存的凭据"),
            Self::AuthorizationRequired => write!(formatter, "需要确认钥匙串访问权限"),
            Self::Failure(message) => write!(formatter, "{message}"),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
enum CredentialState {
    Active,
    SignedOut,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CredentialRecord {
    version: u32,
    state: CredentialState,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    value: Option<String>,
}

impl CredentialRecord {
    fn active(value: &str) -> Self {
        Self {
            version: STORE_VERSION,
            state: CredentialState::Active,
            value: Some(value.to_string()),
        }
    }

    fn signed_out() -> Self {
        Self {
            version: STORE_VERSION,
            state: CredentialState::SignedOut,
            value: None,
        }
    }
}

enum CredentialFileRead {
    Missing,
    SignedOut,
    Active(String),
    Corrupt(Vec<u8>),
    Unsupported(u32),
}

trait LegacyCredentialStore {
    fn read(
        &self,
        service: &str,
        account: &str,
        access: KeychainAccess,
    ) -> Result<Option<String>, CredentialError>;

    fn delete(
        &self,
        service: &str,
        account: &str,
        access: KeychainAccess,
    ) -> Result<(), CredentialError>;
}

struct SystemKeychainStore;

impl LegacyCredentialStore for SystemKeychainStore {
    fn read(
        &self,
        service: &str,
        account: &str,
        access: KeychainAccess,
    ) -> Result<Option<String>, CredentialError> {
        keychain_read(service, account, access)
    }

    fn delete(
        &self,
        service: &str,
        account: &str,
        access: KeychainAccess,
    ) -> Result<(), CredentialError> {
        keychain_delete(service, account, access)
    }
}

fn access_lock() -> &'static Mutex<()> {
    static ACCESS_LOCK: OnceLock<Mutex<()>> = OnceLock::new();
    ACCESS_LOCK.get_or_init(|| Mutex::new(()))
}

fn is_authorization_error(error: &KeyringError) -> bool {
    #[cfg(target_os = "macos")]
    {
        let source = match error {
            KeyringError::PlatformFailure(source) | KeyringError::NoStorageAccess(source) => {
                Some(source.as_ref())
            }
            _ => None,
        };
        if let Some(security_error) =
            source.and_then(|source| source.downcast_ref::<security_framework::base::Error>())
        {
            return matches!(security_error.code(), -25293 | -25308 | -128);
        }
    }
    #[cfg(not(target_os = "macos"))]
    let _ = error;
    false
}

fn classify(error: KeyringError) -> CredentialError {
    match error {
        KeyringError::NoEntry => CredentialError::NoEntry,
        other if is_authorization_error(&other) => CredentialError::AuthorizationRequired,
        other => CredentialError::Failure(other.to_string()),
    }
}

fn run_keychain<T>(
    access: KeychainAccess,
    operation: impl FnOnce() -> Result<T, KeyringError>,
) -> Result<T, CredentialError> {
    let _guard = access_lock()
        .lock()
        .map_err(|_| CredentialError::Failure("无法锁定钥匙串访问。".into()))?;
    #[cfg(not(target_os = "macos"))]
    let _ = access;
    #[cfg(target_os = "macos")]
    let _interaction = if access == KeychainAccess::Background {
        Some(
            security_framework::os::macos::keychain::SecKeychain::disable_user_interaction()
                .map_err(|error| CredentialError::Failure(error.to_string()))?,
        )
    } else {
        None
    };
    operation().map_err(classify)
}

fn keychain_read(
    service: &str,
    account: &str,
    access: KeychainAccess,
) -> Result<Option<String>, CredentialError> {
    let entry = Entry::new(service, account).map_err(classify)?;
    match run_keychain(access, || entry.get_password()) {
        Ok(secret) => Ok(Some(secret)),
        Err(CredentialError::NoEntry) => Ok(None),
        Err(error) => Err(error),
    }
}

fn keychain_delete(
    service: &str,
    account: &str,
    access: KeychainAccess,
) -> Result<(), CredentialError> {
    let entry = Entry::new(service, account).map_err(classify)?;
    match run_keychain(access, || entry.delete_credential()) {
        Ok(()) | Err(CredentialError::NoEntry) => Ok(()),
        Err(error) => Err(error),
    }
}

fn resolve_store_root() -> Result<PathBuf, CredentialError> {
    if let Some(explicit) = env::var_os("FOCUSCODE_HOME") {
        if !explicit.is_empty() {
            return Ok(PathBuf::from(explicit));
        }
    }
    #[cfg(target_os = "windows")]
    let home = env::var_os("USERPROFILE").or_else(|| env::var_os("HOME"));
    #[cfg(not(target_os = "windows"))]
    let home = env::var_os("HOME");
    let home = home
        .filter(|path| !path.is_empty())
        .ok_or_else(|| CredentialError::Failure("无法定位用户主目录，不能保存本机凭据。".into()))?;
    Ok(PathBuf::from(home).join(".focuscode"))
}

fn sanitize_component(value: &str) -> String {
    let mut sanitized = String::new();
    for character in value.chars() {
        if character.is_ascii_alphanumeric() || matches!(character, '-' | '_') {
            sanitized.push(character);
        } else if !sanitized.ends_with('-') {
            sanitized.push('-');
        }
    }
    let trimmed = sanitized.trim_matches('-');
    if trimmed.is_empty() {
        "credential".into()
    } else {
        trimmed.chars().take(64).collect()
    }
}

fn credential_file_name(service: &str, account: &str) -> String {
    match (service, account) {
        (LEETCODE_SERVICE, "session") => "leetcode.json".into(),
        (NOWCODER_SERVICE, "session") => "nowcoder.json".into(),
        (AGENT_SERVICE, "default") => "agent.json".into(),
        _ => format!(
            "{}-{}.json",
            sanitize_component(service),
            sanitize_component(account)
        ),
    }
}

fn credential_path(root: &Path, service: &str, account: &str) -> PathBuf {
    root.join(CREDENTIALS_DIRECTORY)
        .join(credential_file_name(service, account))
}

fn read_credential_file(path: &Path) -> Result<CredentialFileRead, CredentialError> {
    let bytes = match fs::read(path) {
        Ok(bytes) => bytes,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
            return Ok(CredentialFileRead::Missing)
        }
        Err(error) => {
            return Err(CredentialError::Failure(format!(
                "读取本机凭据文件失败：{error}"
            )))
        }
    };
    let record: CredentialRecord = match serde_json::from_slice(&bytes) {
        Ok(record) => record,
        Err(_) => return Ok(CredentialFileRead::Corrupt(bytes)),
    };
    if record.version != STORE_VERSION {
        return Ok(CredentialFileRead::Unsupported(record.version));
    }
    match record.state {
        CredentialState::SignedOut => Ok(CredentialFileRead::SignedOut),
        CredentialState::Active => match record.value {
            Some(value) if !value.is_empty() => Ok(CredentialFileRead::Active(value)),
            _ => Ok(CredentialFileRead::Corrupt(bytes)),
        },
    }
}

fn ensure_private_credentials_directory(root: &Path) -> Result<PathBuf, CredentialError> {
    let directory = root.join(CREDENTIALS_DIRECTORY);
    fs::create_dir_all(&directory)
        .map_err(|error| CredentialError::Failure(format!("无法创建本机凭据目录：{error}")))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(root, fs::Permissions::from_mode(0o700)).map_err(|error| {
            CredentialError::Failure(format!("无法设置本机凭据目录权限：{error}"))
        })?;
        fs::set_permissions(&directory, fs::Permissions::from_mode(0o700)).map_err(|error| {
            CredentialError::Failure(format!("无法设置本机凭据目录权限：{error}"))
        })?;
    }
    Ok(directory)
}

fn write_private_atomic(root: &Path, path: &Path, bytes: &[u8]) -> Result<(), CredentialError> {
    let directory = ensure_private_credentials_directory(root)?;
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("credential");
    let mut attempts = 0;
    let (temporary, mut file) = loop {
        let sequence = TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
        let temporary = directory.join(format!(
            ".{file_name}.{}.{}.tmp",
            std::process::id(),
            sequence
        ));
        let mut options = OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        match options.open(&temporary) {
            Ok(file) => break (temporary, file),
            Err(error) if error.kind() == std::io::ErrorKind::AlreadyExists && attempts < 32 => {
                attempts += 1;
            }
            Err(error) => {
                return Err(CredentialError::Failure(format!(
                    "创建本机凭据临时文件失败：{error}"
                )))
            }
        }
    };
    let write_result = (|| -> std::io::Result<()> {
        file.write_all(bytes)?;
        file.sync_all()?;
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&temporary, fs::Permissions::from_mode(0o600))?;
        }
        Ok(())
    })();
    drop(file);
    if let Err(error) = write_result {
        let _ = fs::remove_file(&temporary);
        return Err(CredentialError::Failure(format!(
            "写入本机凭据失败：{error}"
        )));
    }
    #[cfg(target_os = "windows")]
    {
        if path.exists() {
            if let Err(error) = fs::remove_file(path) {
                let _ = fs::remove_file(&temporary);
                return Err(CredentialError::Failure(format!(
                    "替换本机凭据文件失败：{error}"
                )));
            }
        }
    }
    if let Err(error) = fs::rename(&temporary, path) {
        let _ = fs::remove_file(&temporary);
        return Err(CredentialError::Failure(format!(
            "替换本机凭据文件失败：{error}"
        )));
    }
    Ok(())
}

fn write_record(
    root: &Path,
    path: &Path,
    record: &CredentialRecord,
) -> Result<(), CredentialError> {
    let mut bytes = serde_json::to_vec_pretty(record)
        .map_err(|error| CredentialError::Failure(format!("序列化本机凭据失败：{error}")))?;
    bytes.push(b'\n');
    write_private_atomic(root, path, &bytes)
}

fn isolate_corrupt_file(root: &Path, path: &Path, bytes: &[u8]) {
    let file_name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("credential");
    let timestamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0);
    let sequence = TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
    let backup = path.with_file_name(format!(".{file_name}.corrupt-{timestamp}-{sequence}"));
    if write_private_atomic(root, &backup, bytes).is_err() {
        return;
    }
    let _ = write_record(root, path, &CredentialRecord::signed_out());
}

fn read_from_store<L: LegacyCredentialStore>(
    root: &Path,
    service: &str,
    account: &str,
    access: KeychainAccess,
    legacy: &L,
) -> Result<Option<String>, CredentialError> {
    let path = credential_path(root, service, account);
    match read_credential_file(&path)? {
        CredentialFileRead::Active(value) => Ok(Some(value)),
        CredentialFileRead::SignedOut => Ok(None),
        CredentialFileRead::Unsupported(version) => Err(CredentialError::Failure(format!(
            "本机凭据文件版本 {version} 暂不支持，请升级 FocusCode 或重新登录。"
        ))),
        CredentialFileRead::Corrupt(bytes) => {
            isolate_corrupt_file(root, &path, &bytes);
            Err(CredentialError::Failure(
                "本机凭据文件损坏，已保留备份，请重新登录。".into(),
            ))
        }
        CredentialFileRead::Missing => match legacy.read(service, account, access)? {
            Some(secret) if !secret.is_empty() => {
                write_record(root, &path, &CredentialRecord::active(&secret))?;
                let _ = legacy.delete(service, account, KeychainAccess::Background);
                Ok(Some(secret))
            }
            _ => Ok(None),
        },
    }
}

fn delete_from_store<L: LegacyCredentialStore>(
    root: &Path,
    service: &str,
    account: &str,
    legacy: &L,
) -> Result<(), CredentialError> {
    let path = credential_path(root, service, account);
    write_record(root, &path, &CredentialRecord::signed_out())?;
    let _ = legacy.delete(service, account, KeychainAccess::Background);
    Ok(())
}

pub fn read(
    service: &str,
    account: &str,
    access: KeychainAccess,
) -> Result<Option<String>, CredentialError> {
    let root = resolve_store_root()?;
    read_from_store(&root, service, account, access, &SystemKeychainStore)
}

pub fn write(
    service: &str,
    account: &str,
    secret: &str,
    _access: KeychainAccess,
) -> Result<(), CredentialError> {
    if secret.is_empty() {
        return Err(CredentialError::Failure("凭据内容为空。".into()));
    }
    let root = resolve_store_root()?;
    let path = credential_path(&root, service, account);
    write_record(&root, &path, &CredentialRecord::active(secret))
}

pub fn delete(
    service: &str,
    account: &str,
    _access: KeychainAccess,
) -> Result<(), CredentialError> {
    let root = resolve_store_root()?;
    delete_from_store(&root, service, account, &SystemKeychainStore)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, AtomicUsize};

    struct TestRoot(PathBuf);

    impl TestRoot {
        fn new(label: &str) -> Self {
            let sequence = TEMP_FILE_COUNTER.fetch_add(1, Ordering::Relaxed);
            let path = env::temp_dir().join(format!(
                "focuscode-credentials-{label}-{}-{sequence}",
                std::process::id()
            ));
            let _ = fs::remove_dir_all(&path);
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }

        fn path(&self) -> &Path {
            &self.0
        }
    }

    impl Drop for TestRoot {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    struct FakeLegacy {
        value: Mutex<Option<String>>,
        fail_delete: AtomicBool,
        read_calls: AtomicUsize,
        delete_calls: AtomicUsize,
    }

    impl FakeLegacy {
        fn new(value: Option<&str>) -> Self {
            Self {
                value: Mutex::new(value.map(str::to_string)),
                fail_delete: AtomicBool::new(false),
                read_calls: AtomicUsize::new(0),
                delete_calls: AtomicUsize::new(0),
            }
        }

        fn value(&self) -> Option<String> {
            self.value.lock().unwrap().clone()
        }
    }

    impl LegacyCredentialStore for FakeLegacy {
        fn read(
            &self,
            _service: &str,
            _account: &str,
            _access: KeychainAccess,
        ) -> Result<Option<String>, CredentialError> {
            self.read_calls.fetch_add(1, Ordering::Relaxed);
            Ok(self.value())
        }

        fn delete(
            &self,
            _service: &str,
            _account: &str,
            _access: KeychainAccess,
        ) -> Result<(), CredentialError> {
            self.delete_calls.fetch_add(1, Ordering::Relaxed);
            if self.fail_delete.load(Ordering::Relaxed) {
                return Err(CredentialError::Failure("清理钥匙串失败".into()));
            }
            *self.value.lock().unwrap() = None;
            Ok(())
        }
    }

    #[test]
    fn missing_entry_is_not_an_authorization_failure() {
        assert!(matches!(
            classify(KeyringError::NoEntry),
            CredentialError::NoEntry
        ));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn keychain_authorization_codes_require_user_action() {
        for code in [-25293, -25308, -128] {
            let error = KeyringError::PlatformFailure(Box::new(
                security_framework::base::Error::from_code(code),
            ));
            assert!(matches!(
                classify(error),
                CredentialError::AuthorizationRequired
            ));
        }
    }

    #[test]
    fn local_credential_file_takes_priority_after_migration() {
        let root = TestRoot::new("priority");
        let legacy = FakeLegacy::new(Some("from-keychain"));
        let first = read_from_store(
            root.path(),
            LEETCODE_SERVICE,
            "session",
            KeychainAccess::Background,
            &legacy,
        )
        .unwrap();
        assert_eq!(first.as_deref(), Some("from-keychain"));
        assert_eq!(legacy.read_calls.load(Ordering::Relaxed), 1);
        assert_eq!(legacy.delete_calls.load(Ordering::Relaxed), 1);
        assert_eq!(legacy.value(), None);

        let path = credential_path(root.path(), LEETCODE_SERVICE, "session");
        assert!(fs::read_to_string(&path)
            .unwrap()
            .contains("\"state\": \"active\""));
        write_record(root.path(), &path, &CredentialRecord::active("from-file")).unwrap();
        let second = read_from_store(
            root.path(),
            LEETCODE_SERVICE,
            "session",
            KeychainAccess::Background,
            &legacy,
        )
        .unwrap();
        assert_eq!(second.as_deref(), Some("from-file"));
        assert_eq!(legacy.read_calls.load(Ordering::Relaxed), 1);
    }

    #[test]
    fn signed_out_file_blocks_stale_keychain_fallback() {
        let root = TestRoot::new("signed-out");
        let legacy = FakeLegacy::new(Some("stale-keychain-secret"));
        legacy.fail_delete.store(true, Ordering::Relaxed);
        delete_from_store(root.path(), LEETCODE_SERVICE, "session", &legacy).unwrap();
        assert_eq!(legacy.value().as_deref(), Some("stale-keychain-secret"));

        let loaded = read_from_store(
            root.path(),
            LEETCODE_SERVICE,
            "session",
            KeychainAccess::Background,
            &legacy,
        )
        .unwrap();
        assert_eq!(loaded, None);
        assert_eq!(legacy.read_calls.load(Ordering::Relaxed), 0);
    }

    #[test]
    fn corrupt_file_is_isolated_without_keychain_fallback() {
        let root = TestRoot::new("corrupt");
        let legacy = FakeLegacy::new(Some("stale-keychain-secret"));
        let directory = root.path().join(CREDENTIALS_DIRECTORY);
        fs::create_dir_all(&directory).unwrap();
        let path = credential_path(root.path(), NOWCODER_SERVICE, "session");
        fs::write(&path, b"{broken").unwrap();

        let first = read_from_store(
            root.path(),
            NOWCODER_SERVICE,
            "session",
            KeychainAccess::Background,
            &legacy,
        );
        assert!(matches!(first, Err(CredentialError::Failure(_))));
        assert_eq!(legacy.read_calls.load(Ordering::Relaxed), 0);

        let backups = fs::read_dir(&directory)
            .unwrap()
            .filter_map(|entry| entry.ok())
            .map(|entry| entry.path())
            .filter(|path| {
                path.file_name()
                    .and_then(|name| name.to_str())
                    .map(|name| name.starts_with(".nowcoder.json.corrupt-"))
                    .unwrap_or(false)
            })
            .collect::<Vec<_>>();
        assert_eq!(backups.len(), 1);
        assert_eq!(fs::read(&backups[0]).unwrap(), b"{broken");

        let second = read_from_store(
            root.path(),
            NOWCODER_SERVICE,
            "session",
            KeychainAccess::Background,
            &legacy,
        )
        .unwrap();
        assert_eq!(second, None);
        assert_eq!(legacy.read_calls.load(Ordering::Relaxed), 0);
    }

    #[test]
    fn missing_file_and_missing_keychain_stays_missing() {
        let root = TestRoot::new("empty");
        let legacy = FakeLegacy::new(None);
        let loaded = read_from_store(
            root.path(),
            AGENT_SERVICE,
            "default",
            KeychainAccess::Background,
            &legacy,
        )
        .unwrap();
        assert_eq!(loaded, None);
        assert_eq!(legacy.read_calls.load(Ordering::Relaxed), 1);
        assert!(!credential_path(root.path(), AGENT_SERVICE, "default").exists());
    }

    #[test]
    fn credentials_use_service_specific_file_names() {
        let root = TestRoot::new("names");
        assert_eq!(
            credential_path(root.path(), LEETCODE_SERVICE, "session"),
            root.path().join("credentials/leetcode.json")
        );
        assert_eq!(
            credential_path(root.path(), NOWCODER_SERVICE, "session"),
            root.path().join("credentials/nowcoder.json")
        );
        assert_eq!(
            credential_path(root.path(), AGENT_SERVICE, "default"),
            root.path().join("credentials/agent.json")
        );
    }

    #[cfg(unix)]
    #[test]
    fn writes_private_permissions_without_leaving_temp_files() {
        use std::os::unix::fs::PermissionsExt;

        let root = TestRoot::new("permissions");
        let path = credential_path(root.path(), LEETCODE_SERVICE, "session");
        write_record(
            root.path(),
            &path,
            &CredentialRecord::active("secret-value"),
        )
        .unwrap();
        let mode = |path: &Path| fs::metadata(path).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode(root.path()), 0o700);
        assert_eq!(mode(&root.path().join(CREDENTIALS_DIRECTORY)), 0o700);
        assert_eq!(mode(&path), 0o600);
        assert_eq!(
            fs::read_dir(root.path().join(CREDENTIALS_DIRECTORY))
                .unwrap()
                .count(),
            1
        );
    }
}
