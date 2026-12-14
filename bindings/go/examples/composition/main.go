// SPDX-License-Identifier: Apache-2.0
package main

import (
	"fmt"
	"log"
	"strings"

	"github.com/resonaura/kgx/bindings/go/kgx"
)

func main() {
	dark, err := kgx.LoadTheme("mizu", "dark")
	if err != nil {
		log.Fatal(err)
	}
	defer dark.Close()

	light, err := kgx.LoadTheme("aero", "light")
	if err != nil {
		log.Fatal(err)
	}
	defer light.Close()

	spec := `{"kind":"area","width":360,"height":200,"title":"Go Telemetry","series":[{"name":"ops","y":[18,32,27,45]}]}`
	chartDark, err := kgx.ChartFromJSON(spec, dark)
	if err != nil {
		log.Fatal(err)
	}
	defer chartDark.Close()

	rgba, err := chartDark.ToRGBA(1.0)
	if err != nil {
		log.Fatal(err)
	}

	win, err := kgx.NewWindow(`{"title":"Go Composition","width":680,"height":440}`, true)
	if err != nil {
		log.Fatal(err)
	}
	defer win.Close()

	batch := `[
		["createElement",1,"div"],
		["setStyle",1,{"display":"flex","flexDirection":"column","gap":12,"padding":16}],
		["createElement",2,"text"],
		["setText",2,"Cluster Panel (Theme: mizu dark)"],
		["createElement",3,"img"],
		["setStyle",3,{"width":360,"height":200}],
		["appendChild",1,2],
		["appendChild",1,3],
		["setRoot",1]
	]`
	if err := win.ApplyBatch(batch); err != nil {
		log.Fatal(err)
	}
	if err := win.SetImageRGBA(3, rgba); err != nil {
		log.Fatal(err)
	}
	if _, err := win.Tick(); err != nil {
		log.Fatal(err)
	}

	chartLight, err := kgx.ChartFromJSON(spec, light)
	if err != nil {
		log.Fatal(err)
	}
	defer chartLight.Close()
	lightRGBA, err := chartLight.ToRGBA(1.0)
	if err != nil {
		log.Fatal(err)
	}
	if err := win.SetImageRGBA(3, lightRGBA); err != nil {
		log.Fatal(err)
	}
	if err := win.ApplyBatch(`[["setText",2,"Cluster Panel (Theme: aero light)"]]`); err != nil {
		log.Fatal(err)
	}
	if _, err := win.Tick(); err != nil {
		log.Fatal(err)
	}

	texts, err := win.GetTextJSON()
	if err != nil || !strings.Contains(texts, "aero light") {
		log.Fatalf("unexpected texts=%s err=%v", texts, err)
	}
	fmt.Printf("Go composition verified: %s\n", texts)
	win.StopHeadless()
}
