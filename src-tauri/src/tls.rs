use rcgen::generate_simple_self_signed;
use sha2::{Digest, Sha256};

pub struct LocalTlsIdentity {
    pub cert_pem: String,
    pub key_pem: String,
    pub fingerprint: String,
}

/// Generates an ephemeral or persisted self-signed TLS identity for local-only
/// peer-to-peer WebSocket connections (zero external CA or internet needed).
pub fn generate_local_tls_identity(device_id: &str) -> Result<LocalTlsIdentity, String> {
    let subject_alt_names = vec![
        "localhost".to_string(),
        "127.0.0.1".to_string(),
        format!("{device_id}.local"),
    ];
    let certified = generate_simple_self_signed(subject_alt_names)
        .map_err(|e| format!("failed to generate self-signed cert: {e}"))?;

    let der = certified.cert.der();
    let digest = Sha256::digest(der);
    let hex_str = hex::encode_upper(digest);
    let formatted = hex_str
        .as_bytes()
        .chunks(2)
        .take(8)
        .map(|c| std::str::from_utf8(c).unwrap_or("00"))
        .collect::<Vec<_>>()
        .join(":");

    Ok(LocalTlsIdentity {
        cert_pem: certified.cert.pem(),
        key_pem: certified.key_pair.serialize_pem(),
        fingerprint: format!("SHA256:{formatted}"),
    })
}

/// Validates a 6-digit numeric PIN.
pub fn is_valid_six_digit_pin(pin: &str) -> bool {
    pin.len() == 6 && pin.chars().all(|c| c.is_ascii_digit())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn generates_self_signed_identity() {
        let id = generate_local_tls_identity("test-device").expect("cert");
        assert!(id.cert_pem.contains("BEGIN CERTIFICATE"));
        assert!(id.fingerprint.starts_with("SHA256:"));
    }

    #[test]
    fn validates_six_digit_pin() {
        assert!(is_valid_six_digit_pin("123456"));
        assert!(!is_valid_six_digit_pin("12345"));
        assert!(!is_valid_six_digit_pin("12a456"));
    }
}
