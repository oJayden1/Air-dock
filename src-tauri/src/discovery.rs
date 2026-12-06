use mdns_sd::{ServiceDaemon, ServiceInfo};

use crate::protocol::MDNS_SERVICE_TYPE;

/// Registers this Air-dock instance on the local network via mDNS (`_localconnect._tcp.local.`).
/// Strictly local multicast — zero internet or external DNS dependency.
pub fn start_mdns_advertiser(
    device_id: &str,
    device_name: &str,
    port: u16,
    cert_fingerprint: &str,
) -> Result<ServiceDaemon, String> {
    let daemon = ServiceDaemon::new().map_err(|e| format!("mdns daemon error: {e}"))?;
    let host_name = format!("{device_id}.local.");
    let properties = [
        ("id", device_id),
        ("name", device_name),
        ("fp", cert_fingerprint),
    ];

    let service_info = ServiceInfo::new(
        MDNS_SERVICE_TYPE,
        device_id,
        &host_name,
        "",
        port,
        &properties[..],
    )
    .map_err(|e| format!("mdns service info error: {e}"))?;

    daemon
        .register(service_info)
        .map_err(|e| format!("mdns register error: {e}"))?;

    Ok(daemon)
}
