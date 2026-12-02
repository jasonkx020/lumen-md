//! 意见反馈：POST commerce-hub `/api/v1/feedback`（product=lumen）。

use crate::commercial;
use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FeedbackKind {
    Bug,
    Idea,
    Other,
}

impl FeedbackKind {
    pub fn from_api(s: &str) -> Option<Self> {
        match s.trim().to_ascii_lowercase().as_str() {
            "bug" => Some(Self::Bug),
            "idea" => Some(Self::Idea),
            "other" => Some(Self::Other),
            _ => None,
        }
    }

    pub fn as_api(self) -> &'static str {
        match self {
            Self::Bug => "bug",
            Self::Idea => "idea",
            Self::Other => "other",
        }
    }
}

#[derive(Debug, Serialize)]
struct CreateRequest<'a> {
    product: &'a str,
    kind: &'a str,
    os: &'a str,
    #[serde(skip_serializing_if = "str::is_empty")]
    contact: &'a str,
    body: &'a str,
    app_version: &'a str,
}

fn current_os() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "macos"
    } else if cfg!(target_os = "linux") {
        "linux"
    } else {
        "other"
    }
}

pub fn submit_feedback(
    kind: FeedbackKind,
    body: &str,
    contact: &str,
    app_version: &str,
) -> Result<(), String> {
    let body = body.trim();
    if body.is_empty() {
        return Err("请填写正文".into());
    }
    if body.chars().count() > 4000 {
        return Err("正文过长（最多 4000 字）".into());
    }
    let contact = contact.trim();
    if contact.chars().count() > 200 {
        return Err("联系方式过长".into());
    }

    let req = CreateRequest {
        product: commercial::PRODUCT_CODE,
        kind: kind.as_api(),
        os: current_os(),
        contact,
        body,
        app_version: app_version.trim(),
    };

    let client = reqwest::blocking::Client::builder()
        .user_agent("mojian-feedback/0.1")
        .timeout(std::time::Duration::from_secs(15))
        .build()
        .map_err(|e| format!("创建 HTTP 客户端失败: {e}"))?;

    let resp = client
        .post(commercial::feedback_url())
        .header(reqwest::header::ACCEPT, "application/json")
        .header(reqwest::header::CONTENT_TYPE, "application/json")
        .json(&req)
        .send()
        .map_err(|e| format!("连接反馈服务失败: {e}"))?;

    let status = resp.status();
    let resp_body = resp.text().unwrap_or_default();
    if status.as_u16() != 200 && status.as_u16() != 201 {
        return Err(format_hub_error(status.as_u16(), &resp_body));
    }
    Ok(())
}

fn format_hub_error(status: u16, body: &str) -> String {
    if let Ok(v) = serde_json::from_str::<serde_json::Value>(body) {
        if let Some(e) = v.get("error").and_then(|x| x.as_str()) {
            if !e.is_empty() {
                return format!("反馈服务 {status}: {e}");
            }
        }
    }
    let snippet: String = body.chars().take(120).collect();
    if snippet.trim().is_empty() {
        format!("反馈服务返回 HTTP {status}")
    } else {
        format!("反馈服务 {status}: {snippet}")
    }
}
