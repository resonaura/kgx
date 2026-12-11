// SPDX-License-Identifier: Apache-2.0
package main

import (
	"fmt"
	"log"

	"github.com/resonaura/kgx/bindings/go/kgx"
)

func main() {
	theme, err := kgx.LoadTheme("mizu", "dark")
	if err != nil {
		log.Fatal(err)
	}
	defer theme.Close()

	spec := `{"kind":"bar","width":600,"height":340,"title":"Go Mizu Bar","categories":["A","B","C"],"series":[{"name":"rps","y":[120,240,190]}]}`
	chart, err := kgx.ChartFromJSON(spec, theme)
	if err != nil {
		log.Fatal(err)
	}
	defer chart.Close()

	svg, err := chart.ToSVG()
	if err != nil {
		log.Fatal(err)
	}
	png, err := chart.ToPNG(2.0)
	if err != nil {
		log.Fatal(err)
	}
	fmt.Printf("Go KazumiGX v%s: SVG=%d bytes, PNG=%d bytes\n", kgx.Version(), len(svg), len(png))
}
