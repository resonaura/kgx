use log::{Level, Log, Metadata, Record};

const MODULE_WIDTH: usize = 11;

struct ConsoleLogger;

fn level_tag(level: Level) -> &'static str {
    match level {
        Level::Error => "ERR",
        Level::Warn => "WRN",
        Level::Info => "INF",
        Level::Debug | Level::Trace => "DBG",
    }
}

fn normalize_target(target: &str) -> &str {
    if target.contains("text_system") || target.contains("font") {
        return "fonts";
    }
    if target.contains("shader") || target.contains("wgpu") {
        return "shaders";
    }
    if target.contains("window") {
        return "window";
    }
    if target.starts_with("kgx_web") {
        return "wasm";
    }
    if target == "kgx" || target.starts_with("kgx::") || target.starts_with("kgx_") {
        return "kgx";
    }
    target.split("::").next().unwrap_or("wasm")
}

fn format_timestamp() -> String {
    let now = js_sys::Date::new_0();
    format!(
        "{:02}:{:02}:{:02}.{:03}",
        now.get_hours(),
        now.get_minutes(),
        now.get_seconds(),
        now.get_milliseconds()
    )
}

impl Log for ConsoleLogger {
    fn enabled(&self, _metadata: &Metadata) -> bool {
        true
    }

    fn log(&self, record: &Record) {
        if !self.enabled(record.metadata()) {
            return;
        }

        let time = format_timestamp();
        let tag = level_tag(record.level());
        let module = normalize_target(record.target());
        let bracketed = format!("[{module}]");
        let padded = if bracketed.len() < MODULE_WIDTH {
            format!("{bracketed}{}", " ".repeat(MODULE_WIDTH - bracketed.len()))
        } else {
            bracketed
        };
        let body = record.args().to_string().replace(['\r', '\n', '\t'], " ");
        let message = format!("{time}  {tag}  {padded}  {}", body.trim());
        let js_string = wasm_bindgen::JsValue::from_str(&message);

        match record.level() {
            Level::Error => web_sys::console::error_1(&js_string),
            Level::Warn => web_sys::console::warn_1(&js_string),
            Level::Info => web_sys::console::info_1(&js_string),
            Level::Debug | Level::Trace => web_sys::console::log_1(&js_string),
        }
    }

    fn flush(&self) {}
}

pub fn init_logging() {
    // Without this hook, panics abort with an opaque "unreachable executed"
    // in the browser console instead of a message and backtrace.
    console_error_panic_hook::set_once();

    log::set_logger(&ConsoleLogger).ok();
    log::set_max_level(if cfg!(debug_assertions) {
        log::LevelFilter::Debug
    } else {
        log::LevelFilter::Info
    });
}
