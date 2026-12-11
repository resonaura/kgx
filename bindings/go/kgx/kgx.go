// SPDX-License-Identifier: Apache-2.0

// Package kgx provides Go cgo bindings over the KazumiGX C99 ABI (`libkgx_c`).
package kgx

/*
#cgo CFLAGS: -I${SRCDIR}/../../../crates/engine/packages/cabi/include
#cgo darwin LDFLAGS: -L${SRCDIR}/../../../target/debug -Wl,-rpath,${SRCDIR}/../../../target/debug -lkgx_c
#cgo linux LDFLAGS: -L${SRCDIR}/../../../target/debug -Wl,-rpath,${SRCDIR}/../../../target/debug -lkgx_c
#cgo windows LDFLAGS: -L${SRCDIR}/../../../target/debug -lkgx_c
#include <stdlib.h>
#include "kgx.h"
*/
import "C"

import (
	"errors"
	"fmt"
	"unsafe"
)

// ColorRGBA represents a resolved sRGB color token.
type ColorRGBA struct {
	R, G, B uint8
	A       float64
}

// RGBAImage holds straight RGBA8 rasterized pixel data.
type RGBAImage struct {
	Width  uint32
	Height uint32
	Pixels []byte
}

func lastErr(fallback string) error {
	ptr := C.kgx_last_error()
	if ptr == nil {
		return errors.New(fallback)
	}
	return errors.New(C.GoString(ptr))
}

func takeString(ptr *C.char, fallback string) (string, error) {
	if ptr == nil {
		return "", lastErr(fallback)
	}
	defer C.kgx_string_free(ptr)
	return C.GoString(ptr), nil
}

func takeBytes(buf C.kgx_bytes_t, fallback string) ([]byte, error) {
	defer C.kgx_bytes_free(buf)
	if buf.data == nil || buf.len == 0 {
		return nil, lastErr(fallback)
	}
	return C.GoBytes(unsafe.Pointer(buf.data), C.int(buf.len)), nil
}

func takeRGBA(img C.kgx_rgba_t, fallback string) (*RGBAImage, error) {
	defer C.kgx_rgba_free(img)
	if img.data == nil || img.len == 0 {
		return nil, lastErr(fallback)
	}
	return &RGBAImage{
		Width:  uint32(img.width),
		Height: uint32(img.height),
		Pixels: C.GoBytes(unsafe.Pointer(img.data), C.int(img.len)),
	}, nil
}

// ABIVersion returns the C ABI version number implemented by libkgx_c.
func ABIVersion() uint32 {
	return uint32(C.kgx_abi_version())
}

// Version returns the KazumiGX native library version string.
func Version() string {
	return C.GoString(C.kgx_version_string())
}

// ListThemesJSON returns a JSON array describing all built-in KGX themes.
func ListThemesJSON() (string, error) {
	return takeString(C.kgx_theme_list_json(), "failed to list themes")
}

// Theme wraps an opaque KazumiGX theme handle.
type Theme struct {
	ptr *C.kgx_theme_t
}

// LoadTheme loads a built-in KGX theme (defaulting to Mizu dark when name is empty).
func LoadTheme(name, appearance string) (*Theme, error) {
	var cName, cApp *C.char
	if name != "" {
		cName = C.CString(name)
		defer C.free(unsafe.Pointer(cName))
	}
	if appearance != "" {
		cApp = C.CString(appearance)
		defer C.free(unsafe.Pointer(cApp))
	}
	ptr := C.kgx_theme_load(cName, cApp)
	if ptr == nil {
		return nil, lastErr("failed to load theme")
	}
	return &Theme{ptr: ptr}, nil
}

// ThemeFromJSON parses an exported schema-v1 KGX theme JSON string.
func ThemeFromJSON(raw string) (*Theme, error) {
	cJSON := C.CString(raw)
	defer C.free(unsafe.Pointer(cJSON))
	ptr := C.kgx_theme_from_json(cJSON)
	if ptr == nil {
		return nil, lastErr("failed to parse theme JSON")
	}
	return &Theme{ptr: ptr}, nil
}

func (t *Theme) ToJSON() (string, error) {
	return takeString(C.kgx_theme_to_json(t.ptr), "failed to serialize theme")
}

func (t *Theme) ColorRGBA(token string) (ColorRGBA, error) {
	cTok := C.CString(token)
	defer C.free(unsafe.Pointer(cTok))
	var r, g, b C.uint8_t
	var a C.double
	if C.kgx_theme_color_rgba(t.ptr, cTok, &r, &g, &b, &a) != C.KGX_OK {
		return ColorRGBA{}, lastErr(fmt.Sprintf("failed to read color token %q", token))
	}
	return ColorRGBA{R: uint8(r), G: uint8(g), B: uint8(b), A: float64(a)}, nil
}

func (t *Theme) Close() error {
	if t.ptr != nil {
		C.kgx_theme_free(t.ptr)
		t.ptr = nil
	}
	return nil
}

// Chart wraps an immutable static KGX chart handle.
type Chart struct {
	ptr *C.kgx_chart_t
}

// ChartFromJSON creates a chart from a declarative JSON spec. Nil theme uses Mizu dark.
func ChartFromJSON(specJSON string, theme *Theme) (*Chart, error) {
	cSpec := C.CString(specJSON)
	defer C.free(unsafe.Pointer(cSpec))
	var tPtr *C.kgx_theme_t
	if theme != nil {
		tPtr = theme.ptr
	}
	ptr := C.kgx_chart_from_json(cSpec, tPtr)
	if ptr == nil {
		return nil, lastErr("failed to build chart")
	}
	return &Chart{ptr: ptr}, nil
}

func (c *Chart) ToSVG() (string, error) {
	return takeString(C.kgx_chart_render_svg(c.ptr), "failed to render SVG")
}

func (c *Chart) ToPNG(scale float32) ([]byte, error) {
	return takeBytes(C.kgx_chart_render_png(c.ptr, C.float(scale)), "failed to render PNG")
}

func (c *Chart) ToRGBA(scale float32) (*RGBAImage, error) {
	return takeRGBA(C.kgx_chart_render_rgba(c.ptr, C.float(scale)), "failed to render RGBA")
}

func (c *Chart) ToPDF() ([]byte, error) {
	return takeBytes(C.kgx_chart_render_pdf(c.ptr), "failed to render PDF")
}

func (c *Chart) Close() error {
	if c.ptr != nil {
		C.kgx_chart_free(c.ptr)
		c.ptr = nil
	}
	return nil
}

// Stream wraps a ring-buffer realtime chart handle.
type Stream struct {
	ptr *C.kgx_stream_t
}

func NewStream(configJSON string, theme *Theme) (*Stream, error) {
	var cCfg *C.char
	if configJSON != "" {
		cCfg = C.CString(configJSON)
		defer C.free(unsafe.Pointer(cCfg))
	}
	var tPtr *C.kgx_theme_t
	if theme != nil {
		tPtr = theme.ptr
	}
	ptr := C.kgx_stream_new(cCfg, tPtr)
	if ptr == nil {
		return nil, lastErr("failed to create stream")
	}
	return &Stream{ptr: ptr}, nil
}

func (s *Stream) Push(seriesIdx int, xs, ys []float64) error {
	if len(ys) == 0 {
		return nil
	}
	var xPtr *C.double
	if len(xs) > 0 {
		if len(xs) != len(ys) {
			return errors.New("xs and ys must have identical length")
		}
		xPtr = (*C.double)(unsafe.Pointer(&xs[0]))
	}
	yPtr := (*C.double)(unsafe.Pointer(&ys[0]))
	if C.kgx_stream_push(s.ptr, C.size_t(seriesIdx), xPtr, yPtr, C.size_t(len(ys))) != C.KGX_OK {
		return lastErr("failed to push stream values")
	}
	return nil
}

func (s *Stream) Len(seriesIdx int) int {
	return int(C.kgx_stream_len(s.ptr, C.size_t(seriesIdx)))
}

func (s *Stream) Clear() error {
	if C.kgx_stream_clear(s.ptr) != C.KGX_OK {
		return lastErr("failed to clear stream")
	}
	return nil
}

func (s *Stream) ToSVG() (string, error) {
	return takeString(C.kgx_stream_render_svg(s.ptr), "failed to render stream SVG")
}

func (s *Stream) ToPNG(scale float32) ([]byte, error) {
	return takeBytes(C.kgx_stream_render_png(s.ptr, C.float(scale)), "failed to render stream PNG")
}

func (s *Stream) ToRGBA(scale float32) (*RGBAImage, error) {
	return takeRGBA(C.kgx_stream_render_rgba(s.ptr, C.float(scale)), "failed to render stream RGBA")
}

func (s *Stream) Close() error {
	if s.ptr != nil {
		C.kgx_stream_free(s.ptr)
		s.ptr = nil
	}
	return nil
}

// Window wraps a KazumiGX native GPU window (or headless test window).
type Window struct {
	ptr *C.kgx_window_t
}

func NewWindow(optionsJSON string, headless bool) (*Window, error) {
	var cOpts *C.char
	if optionsJSON != "" {
		cOpts = C.CString(optionsJSON)
		defer C.free(unsafe.Pointer(cOpts))
	}
	ptr := C.kgx_window_new(cOpts, C.bool(headless))
	if ptr == nil {
		return nil, lastErr("failed to create window")
	}
	return &Window{ptr: ptr}, nil
}

func (w *Window) ApplyBatch(batchJSON string) error {
	cBatch := C.CString(batchJSON)
	defer C.free(unsafe.Pointer(cBatch))
	if C.kgx_window_apply_batch(w.ptr, cBatch) != C.KGX_OK {
		return lastErr("failed to apply batch")
	}
	return nil
}

func (w *Window) SetImageRGBA(elementID uint64, img *RGBAImage) error {
	if img == nil || len(img.Pixels) == 0 {
		return errors.New("image pixels must not be empty")
	}
	rc := C.kgx_window_set_image_rgba(
		w.ptr,
		C.uint64_t(elementID),
		C.uint32_t(img.Width),
		C.uint32_t(img.Height),
		(*C.uint8_t)(unsafe.Pointer(&img.Pixels[0])),
		C.size_t(len(img.Pixels)),
	)
	if rc != C.KGX_OK {
		return lastErr("failed to upload RGBA image")
	}
	return nil
}

func (w *Window) ListFontsJSON() (string, error) {
	return takeString(C.kgx_window_list_fonts_json(w.ptr), "failed to list fonts")
}

func (w *Window) GetTextJSON() (string, error) {
	return takeString(C.kgx_window_get_text_json(w.ptr), "failed to read window text")
}

func (w *Window) Tick() (bool, error) {
	rc := int(C.kgx_window_tick(w.ptr))
	if rc < 0 {
		return false, lastErr("window tick failed")
	}
	return rc != 0, nil
}

func (w *Window) Size() (float64, float64, error) {
	var width, height C.double
	if C.kgx_window_get_size(w.ptr, &width, &height) != C.KGX_OK {
		return 0, 0, lastErr("failed to read window size")
	}
	return float64(width), float64(height), nil
}

func (w *Window) StopHeadless() {
	if w.ptr != nil {
		C.kgx_window_stop_headless(w.ptr)
	}
}

func (w *Window) Close() error {
	if w.ptr != nil {
		C.kgx_window_free(w.ptr)
		w.ptr = nil
	}
	return nil
}
