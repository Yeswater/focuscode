use keyring::{Entry, Error as KeyringError};
use std::fmt;
use std::sync::{Mutex, OnceLock};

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

pub fn read(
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

pub fn write(
    service: &str,
    account: &str,
    secret: &str,
    access: KeychainAccess,
) -> Result<(), CredentialError> {
    let entry = Entry::new(service, account).map_err(classify)?;
    run_keychain(access, || entry.set_password(secret))
}

pub fn delete(service: &str, account: &str, access: KeychainAccess) -> Result<(), CredentialError> {
    let entry = Entry::new(service, account).map_err(classify)?;
    match run_keychain(access, || entry.delete_credential()) {
        Ok(()) | Err(CredentialError::NoEntry) => Ok(()),
        Err(error) => Err(error),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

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
}
