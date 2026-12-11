/*
 * KazumiGX
 * Licensed under the Apache License, Version 2.0; see LICENSE.
 * SPDX-License-Identifier: Apache-2.0.
 *
 * C++17 header-only RAII wrapper over the KazumiGX C99 ABI (`kgx.h`).
 */

#ifndef KGX_HPP
#define KGX_HPP

#include <cstdint>
#include <fstream>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

#include "kgx.h"

namespace kgx {

struct ColorRgba {
  uint8_t r;
  uint8_t g;
  uint8_t b;
  double a;
};

struct RgbaImage {
  uint32_t width;
  uint32_t height;
  std::vector<uint8_t> pixels;
};

struct WindowSize {
  double width;
  double height;
};

class Error : public std::runtime_error {
 public:
  explicit Error(const std::string& msg) : std::runtime_error(msg) {}
};

namespace detail {

inline std::string last_error_or(const char* fallback) {
  const char* msg = ::kgx_last_error();
  return (msg && *msg) ? std::string(msg) : std::string(fallback);
}

inline std::string take_string(char* ptr, const char* fallback) {
  if (!ptr) throw Error(last_error_or(fallback));
  std::string out(ptr);
  ::kgx_string_free(ptr);
  return out;
}

inline std::vector<uint8_t> take_bytes(kgx_bytes_t buf, const char* fallback) {
  if (!buf.data || buf.len == 0) {
    ::kgx_bytes_free(buf);
    throw Error(last_error_or(fallback));
  }
  std::vector<uint8_t> out(buf.data, buf.data + buf.len);
  ::kgx_bytes_free(buf);
  return out;
}

inline RgbaImage take_rgba(kgx_rgba_t img, const char* fallback) {
  if (!img.data || img.len == 0) {
    ::kgx_rgba_free(img);
    throw Error(last_error_or(fallback));
  }
  RgbaImage out{img.width, img.height, std::vector<uint8_t>(img.data, img.data + img.len)};
  ::kgx_rgba_free(img);
  return out;
}

inline void check(kgx_status_t status, const char* fallback) {
  if (status != KGX_OK) throw Error(last_error_or(fallback));
}

}  // namespace detail

inline uint32_t abi_version() { return ::kgx_abi_version(); }
inline std::string version_string() { return std::string(::kgx_version_string()); }

inline void register_chart_font(const std::vector<uint8_t>& bytes) {
  detail::check(::kgx_charts_register_font(bytes.data(), bytes.size()),
                "failed to register chart font");
}

class Theme {
 public:
  Theme() = delete;
  Theme(const Theme&) = delete;
  Theme& operator=(const Theme&) = delete;

  Theme(Theme&& other) noexcept : handle_(std::exchange(other.handle_, nullptr)) {}
  Theme& operator=(Theme&& other) noexcept {
    if (this != &other) {
      reset();
      handle_ = std::exchange(other.handle_, nullptr);
    }
    return *this;
  }

  ~Theme() { reset(); }

  static Theme load(const std::string& name = "mizu", const std::string& appearance = "") {
    const char* app_ptr = appearance.empty() ? nullptr : appearance.c_str();
    kgx_theme_t* h = ::kgx_theme_load(name.c_str(), app_ptr);
    if (!h) throw Error(detail::last_error_or("failed to load theme"));
    return Theme(h);
  }

  static Theme from_json(const std::string& json) {
    kgx_theme_t* h = ::kgx_theme_from_json(json.c_str());
    if (!h) throw Error(detail::last_error_or("failed to parse theme JSON"));
    return Theme(h);
  }

  static std::string list_json() {
    return detail::take_string(::kgx_theme_list_json(), "failed to list themes");
  }

  std::string to_json() const {
    return detail::take_string(::kgx_theme_to_json(handle_), "failed to serialize theme");
  }

  ColorRgba color_rgba(const std::string& token) const {
    ColorRgba out{0, 0, 0, 0.0};
    detail::check(
        ::kgx_theme_color_rgba(handle_, token.c_str(), &out.r, &out.g, &out.b, &out.a),
        "failed to resolve color token");
    return out;
  }

  const kgx_theme_t* raw() const { return handle_; }

 private:
  explicit Theme(kgx_theme_t* handle) : handle_(handle) {}
  void reset() {
    if (handle_) {
      ::kgx_theme_free(handle_);
      handle_ = nullptr;
    }
  }
  kgx_theme_t* handle_;
};

class Chart {
 public:
  Chart(const Chart&) = delete;
  Chart& operator=(const Chart&) = delete;

  Chart(Chart&& other) noexcept : handle_(std::exchange(other.handle_, nullptr)) {}
  Chart& operator=(Chart&& other) noexcept {
    if (this != &other) {
      reset();
      handle_ = std::exchange(other.handle_, nullptr);
    }
    return *this;
  }

  ~Chart() { reset(); }

  static Chart from_json(const std::string& spec_json, const Theme* theme = nullptr) {
    kgx_chart_t* h = ::kgx_chart_from_json(spec_json.c_str(), theme ? theme->raw() : nullptr);
    if (!h) throw Error(detail::last_error_or("failed to create chart"));
    return Chart(h);
  }

  std::string to_svg() const {
    return detail::take_string(::kgx_chart_render_svg(handle_), "failed to render SVG");
  }

  std::vector<uint8_t> to_png(float scale = 2.0f) const {
    return detail::take_bytes(::kgx_chart_render_png(handle_, scale), "failed to render PNG");
  }

  RgbaImage to_rgba(float scale = 2.0f) const {
    return detail::take_rgba(::kgx_chart_render_rgba(handle_, scale), "failed to render RGBA");
  }

  std::vector<uint8_t> to_pdf() const {
    return detail::take_bytes(::kgx_chart_render_pdf(handle_), "failed to render PDF");
  }

  void save_png(const std::string& path, float scale = 2.0f) const {
    auto bytes = to_png(scale);
    std::ofstream out(path, std::ios::binary);
    if (!out) throw Error("failed to open output file: " + path);
    out.write(reinterpret_cast<const char*>(bytes.data()), static_cast<std::streamsize>(bytes.size()));
  }

 private:
  explicit Chart(kgx_chart_t* handle) : handle_(handle) {}
  void reset() {
    if (handle_) {
      ::kgx_chart_free(handle_);
      handle_ = nullptr;
    }
  }
  kgx_chart_t* handle_;
};

class Stream {
 public:
  Stream(const Stream&) = delete;
  Stream& operator=(const Stream&) = delete;

  Stream(Stream&& other) noexcept : handle_(std::exchange(other.handle_, nullptr)) {}
  Stream& operator=(Stream&& other) noexcept {
    if (this != &other) {
      reset();
      handle_ = std::exchange(other.handle_, nullptr);
    }
    return *this;
  }

  ~Stream() { reset(); }

  explicit Stream(const std::string& config_json = "", const Theme* theme = nullptr) {
    const char* cfg = config_json.empty() ? nullptr : config_json.c_str();
    handle_ = ::kgx_stream_new(cfg, theme ? theme->raw() : nullptr);
    if (!handle_) throw Error(detail::last_error_or("failed to create stream"));
  }

  void push(size_t series_idx, const std::vector<double>& ys) {
    detail::check(::kgx_stream_push(handle_, series_idx, nullptr, ys.data(), ys.size()),
                  "failed to push stream values");
  }

  void push(size_t series_idx, const std::vector<double>& xs, const std::vector<double>& ys) {
    if (xs.size() != ys.size()) throw Error("xs and ys must have identical length");
    detail::check(::kgx_stream_push(handle_, series_idx, xs.data(), ys.data(), ys.size()),
                  "failed to push stream values");
  }

  size_t len(size_t series_idx = 0) const { return ::kgx_stream_len(handle_, series_idx); }
  void clear() { detail::check(::kgx_stream_clear(handle_), "failed to clear stream"); }

  std::string to_svg() const {
    return detail::take_string(::kgx_stream_render_svg(handle_), "failed to render stream SVG");
  }

  std::vector<uint8_t> to_png(float scale = 2.0f) const {
    return detail::take_bytes(::kgx_stream_render_png(handle_, scale),
                              "failed to render stream PNG");
  }

  RgbaImage to_rgba(float scale = 2.0f) const {
    return detail::take_rgba(::kgx_stream_render_rgba(handle_, scale),
                             "failed to render stream RGBA");
  }

  std::vector<uint8_t> to_pdf() const {
    return detail::take_bytes(::kgx_stream_render_pdf(handle_), "failed to render stream PDF");
  }

 private:
  void reset() {
    if (handle_) {
      ::kgx_stream_free(handle_);
      handle_ = nullptr;
    }
  }
  kgx_stream_t* handle_;
};

class Window {
 public:
  Window(const Window&) = delete;
  Window& operator=(const Window&) = delete;

  Window(Window&& other) noexcept : handle_(std::exchange(other.handle_, nullptr)) {}
  Window& operator=(Window&& other) noexcept {
    if (this != &other) {
      reset();
      handle_ = std::exchange(other.handle_, nullptr);
    }
    return *this;
  }

  ~Window() { reset(); }

  explicit Window(const std::string& options_json = "", bool headless = false) {
    const char* opts = options_json.empty() ? nullptr : options_json.c_str();
    handle_ = ::kgx_window_new(opts, headless);
    if (!handle_) throw Error(detail::last_error_or("failed to create window"));
  }

  void apply_batch(const std::string& batch_json) {
    detail::check(::kgx_window_apply_batch(handle_, batch_json.c_str()), "failed to apply batch");
  }

  void set_image_rgba(uint64_t element_id, const RgbaImage& img) {
    detail::check(::kgx_window_set_image_rgba(handle_, element_id, img.width, img.height,
                                              img.pixels.data(), img.pixels.size()),
                  "failed to upload RGBA image");
  }

  void set_image_encoded(uint64_t element_id, const std::vector<uint8_t>& bytes) {
    detail::check(::kgx_window_set_image_encoded(handle_, element_id, bytes.data(), bytes.size()),
                  "failed to upload encoded image");
  }

  void register_font(const std::vector<uint8_t>& bytes) {
    detail::check(::kgx_window_register_font(handle_, bytes.data(), bytes.size()),
                  "failed to register window font");
  }

  std::string list_fonts_json() const {
    return detail::take_string(::kgx_window_list_fonts_json(handle_), "failed to list fonts");
  }

  std::string get_text_json() const {
    return detail::take_string(::kgx_window_get_text_json(handle_), "failed to read window text");
  }

  bool tick() {
    int32_t rc = ::kgx_window_tick(handle_);
    if (rc < 0) throw Error(detail::last_error_or("window tick failed"));
    return rc != 0;
  }

  WindowSize size() const {
    WindowSize out{0.0, 0.0};
    detail::check(::kgx_window_get_size(handle_, &out.width, &out.height),
                  "failed to read window size");
    return out;
  }

  void set_title(const std::string& title) {
    detail::check(::kgx_window_set_title(handle_, title.c_str()), "failed to set window title");
  }

  void activate() { detail::check(::kgx_window_activate(handle_), "failed to activate window"); }

  void stop_headless() { ::kgx_window_stop_headless(handle_); }

 private:
  void reset() {
    if (handle_) {
      ::kgx_window_free(handle_);
      handle_ = nullptr;
    }
  }
  kgx_window_t* handle_;
};

}  // namespace kgx

#endif  // KGX_HPP
