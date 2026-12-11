/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 */

use std::io::Write;
use std::time::{SystemTime, UNIX_EPOCH};

use log::{Level, LevelFilter, Record};

const RESET: &str = "\x1b[0m";
const DIM: &str = "\x1b[2m";
const BOLD: &str = "\x1b[1m";
const MODULE_WIDTH: usize = 11;

const FALLBACK_COLORS: &[&str] = &[
    "\x1b[38;5;39m",
    "\x1b[38;5;42m",
    "\x1b[38;5;45m",
    "\x1b[38;5;75m",
    "\x1b[38;5;81m",
    "\x1b[38;5;114m",
    "\x1b[38;5;141m",
    "\x1b[38;5;147m",
    "\x1b[38;5;179m",
    "\x1b[38;5;183m",
    "\x1b[38;5;208m",
    "\x1b[38;5;212m",
    "\x1b[38;5;214m",
    "\x1b[38;5;216m",
    "\x1b[38;5;220m",
];

fn level_badge(level: Level) -> (&'static str, &'static str, &'static str) {
    match level {
        Level::Error => ("ERR", "\x1b[38;5;203m", "\x1b[38;5;210m"),
        Level::Warn => ("WRN", "\x1b[38;5;221m", "\x1b[38;5;223m"),
        Level::Info => ("INF", "\x1b[38;5;78m", ""),
        Level::Debug | Level::Trace => ("DBG", "\x1b[38;5;245m", DIM),
    }
}

pub(crate) fn normalize_target(target: &str) -> &str {
    if target.contains("windows_legacy") || target.contains("host_legacy") {
        return "legacy";
    }
    if target.contains("text_system") || target.contains("::text") || target.contains("font") {
        return "fonts";
    }
    if target.contains("a11y") || target.contains("accessibility") {
        return "a11y";
    }
    if target.contains("shader") || target.contains("metal") || target.contains("wgpu") {
        return "shaders";
    }
    if target.contains("window") {
        return "window";
    }
    if target == "kgx"
        || target.starts_with("kgx::")
        || target.starts_with("kgx_native")
        || target.starts_with("kgx_macos")
        || target.starts_with("kgx_linux")
        || target.starts_with("kgx_windows")
        || target.starts_with("kgx_platform")
    {
        return "kgx";
    }
    target.split("::").next().unwrap_or("kgx")
}

fn module_ansi_color(module: &str) -> &'static str {
    match module {
        "kgx" | "engine" => "\x1b[38;5;45m",
        "react" => "\x1b[38;5;75m",
        "window" => "\x1b[38;5;39m",
        "renderer" => "\x1b[38;5;42m",
        "materials" => "\x1b[38;5;183m",
        "touchbar" => "\x1b[38;5;147m",
        "haptics" => "\x1b[38;5;114m",
        "identity" => "\x1b[38;5;81m",
        "fonts" => "\x1b[38;5;179m",
        "shaders" => "\x1b[38;5;212m",
        "canvas" => "\x1b[38;5;213m",
        "terminal" => "\x1b[38;5;141m",
        "host" => "\x1b[38;5;110m",
        "legacy" => "\x1b[38;5;208m",
        "wasm" => "\x1b[38;5;214m",
        _ => {
            let mut hash: u32 = 2_166_136_261;
            for byte in module.as_bytes() {
                hash ^= u32::from(*byte);
                hash = hash.wrapping_mul(16_777_619);
            }
            FALLBACK_COLORS[(hash as usize) % FALLBACK_COLORS.len()]
        }
    }
}

fn is_token_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, '.' | '_' | '~' | '+' | '/' | '=' | '-')
}

pub(crate) fn redact_log_text(input: &str) -> String {
    let mut single_line = String::with_capacity(input.len());
    let mut prev_space = true;
    for ch in input.chars() {
        let mapped = if matches!(ch, '\r' | '\n' | '\t') {
            ' '
        } else {
            ch
        };
        if mapped == ' ' {
            if !prev_space {
                single_line.push(' ');
                prev_space = true;
            }
        } else {
            single_line.push(mapped);
            prev_space = false;
        }
    }
    let trimmed = single_line.trim();
    let mut out = String::with_capacity(trimmed.len());
    let mut words = trimmed.split(' ').peekable();
    let mut first = true;
    while let Some(word) = words.next() {
        if !first {
            out.push(' ');
        }
        first = false;
        if (word.eq_ignore_ascii_case("Bearer") || word.eq_ignore_ascii_case("Basic"))
            && words
                .peek()
                .is_some_and(|next| next.len() >= 8 && next.chars().all(is_token_char))
        {
            out.push_str(word);
            out.push_str(" [redacted]");
            let _ = words.next();
            continue;
        }
        if let Some(sep) = word.find(['=', ':']) {
            let key = &word[..sep];
            let val = &word[sep + 1..];
            if !val.is_empty()
                && matches!(
                    key.to_ascii_lowercase().as_str(),
                    "token"
                        | "password"
                        | "passwd"
                        | "secret"
                        | "local_key"
                        | "access_token"
                        | "refresh_token"
                        | "ingress_session"
                        | "authorization"
                        | "api_key"
                        | "private_key"
                )
            {
                out.push_str(key);
                out.push(word.as_bytes()[sep] as char);
                out.push_str("[redacted]");
                continue;
            }
        }
        out.push_str(word);
    }
    out
}

fn format_timestamp(now: SystemTime) -> String {
    let dur = now.duration_since(UNIX_EPOCH).unwrap_or_default();
    let secs_of_day = dur.as_secs() % 86_400;
    let hours = secs_of_day / 3_600;
    let minutes = (secs_of_day % 3_600) / 60;
    let seconds = secs_of_day % 60;
    let millis = dur.subsec_millis();
    format!("{hours:02}:{minutes:02}:{seconds:02}.{millis:03}")
}

pub(crate) fn format_record_line(
    level: Level,
    target: &str,
    message: &str,
    color: bool,
    time: &str,
) -> String {
    let (tag, badge_color, body_color) = level_badge(level);
    let module = normalize_target(target);
    let bracketed = format!("[{module}]");
    let padded = if bracketed.len() < MODULE_WIDTH {
        format!("{bracketed}{}", " ".repeat(MODULE_WIDTH - bracketed.len()))
    } else {
        bracketed
    };
    let body = redact_log_text(message);
    if !color {
        return format!("{time}  {tag}  {padded}  {body}");
    }
    let mod_color = module_ansi_color(module);
    let body_end = if body_color.is_empty() { "" } else { RESET };
    format!(
        "{DIM}{time}{RESET}  {BOLD}{badge_color}{tag}{RESET}  {BOLD}{mod_color}{padded}{RESET}  {body_color}{body}{body_end}"
    )
}

fn color_enabled() -> bool {
    if let Ok(explicit) = std::env::var("KGX_LOG_COLOR") {
        let lower = explicit.trim().to_ascii_lowercase();
        if matches!(lower.as_str(), "0" | "false" | "never") {
            return false;
        }
        if matches!(lower.as_str(), "1" | "true" | "always") {
            return true;
        }
    }
    if std::env::var_os("NO_COLOR").is_some() {
        return false;
    }
    if let Ok(force) = std::env::var("FORCE_COLOR") {
        if !force.is_empty() && force != "0" {
            return true;
        }
    }
    if std::env::var_os("VITEST").is_some() {
        return false;
    }
    if std::env::var("TERM")
        .map(|t| t.eq_ignore_ascii_case("dumb"))
        .unwrap_or(false)
    {
        return false;
    }
    true
}

fn parse_level_filter(raw: &str) -> Option<LevelFilter> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "trace" => Some(LevelFilter::Trace),
        "debug" => Some(LevelFilter::Debug),
        "info" => Some(LevelFilter::Info),
        "warn" | "warning" => Some(LevelFilter::Warn),
        "error" => Some(LevelFilter::Error),
        "silent" | "off" => Some(LevelFilter::Off),
        _ => None,
    }
}

/// Initializes the Rust engine logger with KazumiGX's Haus-style format.
/// Respects `KGX_LOG_LEVEL` (falling back to `RUST_LOG`, default `warn`) and `KGX_LOG_COLOR`.
pub fn init_logging() {
    let mut builder =
        env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("warn"));
    if let Ok(raw) = std::env::var("KGX_LOG_LEVEL") {
        if let Some(filter) = parse_level_filter(&raw) {
            builder.filter_level(filter);
        }
    }
    builder.format(|buf, record: &Record<'_>| {
        let time = format_timestamp(SystemTime::now());
        let line = format_record_line(
            record.level(),
            record.target(),
            &record.args().to_string(),
            color_enabled(),
            &time,
        );
        writeln!(buf, "{line}")
    });
    let _ = builder.try_init();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn formats_plain_and_colored_haus_lines() {
        let plain = format_record_line(
            Level::Info,
            "kgx_native::renderer",
            "created native window",
            false,
            "09:05:03.042",
        );
        assert_eq!(plain, "09:05:03.042  INF  [kgx]        created native window");

        let colored = format_record_line(
            Level::Warn,
            "kgx_macos::window",
            "surface resize\nclamped",
            true,
            "09:05:03.042",
        );
        assert!(colored.contains("\x1b[38;5;221mWRN"));
        assert!(colored.contains("[window]   "));
        assert!(colored.contains("surface resize clamped"));
    }

    #[test]
    fn normalizes_targets_and_redacts_secrets() {
        assert_eq!(normalize_target("kgx_macos::text_system"), "fonts");
        assert_eq!(normalize_target("kgx_windows_legacy::d3d9"), "legacy");
        assert_eq!(normalize_target("kgx::window::a11y"), "a11y");
        assert_eq!(normalize_target("kgx_macos::metal_renderer"), "shaders");

        assert_eq!(
            redact_log_text("Authorization: Bearer supersecret12345\ntoken=abc123456"),
            "Authorization: Bearer [redacted] token=[redacted]"
        );
    }
}
