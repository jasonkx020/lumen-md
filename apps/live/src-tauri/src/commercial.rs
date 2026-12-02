//! 商用官网 / commerce-hub 公开地址（产品码 `lumen` = 墨见）。

/// 公开站点基址（与 commerce-hub `COMMERCE_PUBLIC_BASE` 对齐）。
pub const PUBLIC_BASE: &str = "https://ycwl.lvhuazixun.cn";

/// 产品码（反馈 / 发版 API）。
pub const PRODUCT_CODE: &str = "lumen";

/// 最新版本 JSON。
pub fn update_json_url() -> String {
    format!("{PUBLIC_BASE}/api/v1/products/{PRODUCT_CODE}/latest.json")
}

/// 下载页（JSON 无 download_url 时回退）。
pub fn download_page_url() -> String {
    format!("{PUBLIC_BASE}/{PRODUCT_CODE}/download")
}

/// 意见反馈接口。
pub fn feedback_url() -> String {
    format!("{PUBLIC_BASE}/api/v1/feedback")
}
