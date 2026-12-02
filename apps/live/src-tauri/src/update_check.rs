//! 检查 commerce-hub `lumen/latest.json` 是否有更新（不自动安装）。

use crate::commercial;
use serde::Serialize;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub download_url: String,
    pub release_name: Option<String>,
}

#[derive(Debug, serde::Deserialize)]
struct LatestJson {
    version: String,
    #[serde(default)]
    download_url: Option<String>,
    #[serde(default)]
    notes: Option<String>,
    #[serde(default)]
    changelog: Option<String>,
}

/// 去掉常见前缀（`v` / `V`）后解析 `major.minor.patch`。
fn parse_semver(raw: &str) -> Option<(u64, u64, u64)> {
    let s = raw.trim().trim_start_matches(['v', 'V']);
    let mut parts = s.split(|c: char| c == '.' || c == '-' || c == '+');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next().unwrap_or("0").parse().unwrap_or(0);
    let patch_raw = parts.next().unwrap_or("0");
    let patch = patch_raw
        .chars()
        .take_while(|c| c.is_ascii_digit())
        .collect::<String>()
        .parse()
        .unwrap_or(0);
    Some((major, minor, patch))
}

fn is_newer(latest: &str, current: &str) -> bool {
    match (parse_semver(latest), parse_semver(current)) {
        (Some(l), Some(c)) => l > c,
        _ => {
            latest.trim().trim_start_matches(['v', 'V'])
                != current.trim().trim_start_matches(['v', 'V'])
        }
    }
}

fn normalize_tag(tag: &str) -> String {
    tag.trim().trim_start_matches(['v', 'V']).to_string()
}

pub fn check_latest(current_version: &str) -> anyhow::Result<UpdateCheckResult> {
    let client = reqwest::blocking::Client::builder()
        .user_agent("mojian-update-check/0.1")
        .timeout(std::time::Duration::from_secs(15))
        .build()?;

    let resp = client
        .get(commercial::update_json_url())
        .header(reqwest::header::ACCEPT, "application/json")
        .send()?;

    if resp.status() == reqwest::StatusCode::NOT_FOUND {
        anyhow::bail!("尚未在官网发布版本（latest.json 不存在）");
    }
    if !resp.status().is_success() {
        anyhow::bail!("检查更新失败：HTTP {}", resp.status());
    }

    let latest: LatestJson = resp.json()?;
    let latest_ver = normalize_tag(&latest.version);
    if latest_ver.is_empty() {
        anyhow::bail!("latest.json 缺少 version");
    }
    let current = normalize_tag(current_version);
    let download_url = latest
        .download_url
        .as_deref()
        .map(str::trim)
        .filter(|u| u.starts_with("https://"))
        .map(|u| u.to_string())
        .unwrap_or_else(commercial::download_page_url);

    let release_name = latest
        .notes
        .or(latest.changelog)
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty());

    Ok(UpdateCheckResult {
        current_version: current.clone(),
        latest_version: latest_ver.clone(),
        update_available: is_newer(&latest_ver, &current),
        download_url,
        release_name,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_newer() {
        assert!(is_newer("0.2.0", "0.1.0"));
        assert!(is_newer("v0.1.1", "0.1.0"));
        assert!(!is_newer("0.1.0", "0.1.0"));
        assert!(!is_newer("0.1.0", "0.2.0"));
    }
}
