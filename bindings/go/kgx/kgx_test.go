// SPDX-License-Identifier: Apache-2.0
package kgx_test

import (
	"bytes"
	"strings"
	"testing"

	"github.com/resonaura/kgx/bindings/go/kgx"
)

func TestThemesChartsStreamAndHeadlessWindow(t *testing.T) {
	if got := kgx.ABIVersion(); got != 1 {
		t.Fatalf("ABIVersion = %d, want 1", got)
	}
	if kgx.Version() == "" {
		t.Fatal("Version should not be empty")
	}

	themesJSON, err := kgx.ListThemesJSON()
	if err != nil || !strings.Contains(themesJSON, "mizu-dark") {
		t.Fatalf("ListThemesJSON failed: %v", err)
	}

	theme, err := kgx.LoadTheme("mizu", "dark")
	if err != nil {
		t.Fatalf("LoadTheme failed: %v", err)
	}
	defer theme.Close()

	bg, err := theme.ColorRGBA("background")
	if err != nil || bg.R != 0 || bg.G != 0 || bg.B != 0 {
		t.Fatalf("unexpected mizu dark background: %+v, err=%v", bg, err)
	}

	spec := `{"kind":"line","width":360,"height":220,"title":"Go Mizu Chart","series":[{"name":"loss","y":[1.4,0.9,0.5,0.2]}]}`
	chart, err := kgx.ChartFromJSON(spec, theme)
	if err != nil {
		t.Fatalf("ChartFromJSON failed: %v", err)
	}
	defer chart.Close()

	svg, err := chart.ToSVG()
	if err != nil || !strings.Contains(svg, "Go Mizu Chart") {
		t.Fatalf("ToSVG failed: %v", err)
	}
	png, err := chart.ToPNG(1.0)
	if err != nil || !bytes.HasPrefix(png, []byte{0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'}) {
		t.Fatalf("ToPNG failed: %v", err)
	}
	pdf, err := chart.ToPDF()
	if err != nil || !bytes.HasPrefix(pdf, []byte("%PDF-1.4\n")) {
		t.Fatalf("ToPDF failed: %v", err)
	}
	rgba, err := chart.ToRGBA(1.0)
	if err != nil || rgba.Width != 360 || rgba.Height != 220 {
		t.Fatalf("ToRGBA failed: %v", err)
	}

	stream, err := kgx.NewStream(`{"capacity":16,"title":"Go Stream"}`, theme)
	if err != nil {
		t.Fatalf("NewStream failed: %v", err)
	}
	defer stream.Close()

	if err := stream.Push(0, nil, []float64{1, 2, 3, 4}); err != nil {
		t.Fatalf("stream Push failed: %v", err)
	}
	if stream.Len(0) != 4 {
		t.Fatalf("stream Len = %d, want 4", stream.Len(0))
	}

	win, err := kgx.NewWindow(`{"title":"Go Window","width":640,"height":400}`, true)
	if err != nil {
		t.Fatalf("NewWindow failed: %v", err)
	}
	defer win.Close()

	w, h, err := win.Size()
	if err != nil || w != 640 || h != 400 {
		t.Fatalf("Size = (%v, %v), err=%v", w, h, err)
	}

	batch := `[["createElement",1,"div"],["createElement",2,"text"],["setText",2,"Hello Go"],["createElement",3,"img"],["appendChild",1,2],["appendChild",1,3],["setRoot",1]]`
	if err := win.ApplyBatch(batch); err != nil {
		t.Fatalf("ApplyBatch failed: %v", err)
	}
	if err := win.SetImageRGBA(3, rgba); err != nil {
		t.Fatalf("SetImageRGBA failed: %v", err)
	}
	texts, err := win.GetTextJSON()
	if err != nil || !strings.Contains(texts, "Hello Go") {
		t.Fatalf("GetTextJSON = %q, err=%v", texts, err)
	}
	running, err := win.Tick()
	if err != nil || !running {
		t.Fatalf("Tick = %v, err=%v", running, err)
	}
	win.StopHeadless()
	running, err = win.Tick()
	if err != nil || running {
		t.Fatalf("Tick after stop = %v, err=%v", running, err)
	}
}
