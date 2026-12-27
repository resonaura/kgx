#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
"""
Assembles a multi-platform color emoji TrueType font (.ttf) from rasterized PNG glyphs.

Produces a single TTF containing:
- `cmap` (format 12) for all single-codepoint emoji and sequence components
- `GSUB` (`ccmp` + `rlig` LookupType 4 ligatures) for flags, ZWJ, skin tones, keycaps, VS16
- `CBDT` / `CBLC` (format 17 PNG bitmaps) for Linux FreeType/Fontconfig, Chrome, Firefox, KGX Swash
- `sbix` (PNG strikes) for Safari / macOS CoreText
"""

import json
import os
import sys
from collections import defaultdict
from fontTools.fontBuilder import FontBuilder
from fontTools.ttLib import newTable
from fontTools.ttLib.tables import C_B_D_T_, C_B_L_C_, E_B_L_C_, otTables
from fontTools.ttLib.tables.sbixStrike import Strike
from fontTools.ttLib.tables.sbixGlyph import Glyph as SbixGlyph
from fontTools.ttLib.tables._g_l_y_f import Glyph as GlyfGlyph


UPEM = 1024
ASCENT = 900
DESCENT = -124
ADVANCE = 1024


def glyph_name_for(seq):
    return "u" + "_".join(f"{cp:X}" for cp in seq)


def build_gsub(glyph_order, ligatures_by_first):
    gsub = newTable("GSUB")
    table = otTables.GSUB()
    table.Version = 0x00010000

    lookup = otTables.Lookup()
    lookup.LookupType = 4
    lookup.LookupFlag = 0
    subtable = otTables.LigatureSubst()
    subtable.Format = 1
    subtable.ligatures = {}

    for first_glyph, entries in ligatures_by_first.items():
        # Longest sequences first so ZWJ / skin-tone / VS16 sequences match before shorter prefixes.
        entries.sort(key=lambda item: (-len(item[0]), item[0]))
        seen = set()
        lig_list = []
        for components, target_glyph in entries:
            key = tuple(components)
            if key in seen:
                continue
            seen.add(key)
            lig = otTables.Ligature()
            lig.Component = list(components)
            lig.LigGlyph = target_glyph
            lig_list.append(lig)
        if lig_list:
            subtable.ligatures[first_glyph] = lig_list

    lookup.SubTable = [subtable]
    lookup.SubTableCount = 1

    lookup_list = otTables.LookupList()
    lookup_list.Lookup = [lookup]
    lookup_list.LookupCount = 1
    table.LookupList = lookup_list

    features = []
    for tag in ("ccmp", "rlig"):
        rec = otTables.FeatureRecord()
        rec.FeatureTag = tag
        feat = otTables.Feature()
        feat.FeatureParams = None
        feat.LookupListIndex = [0]
        feat.LookupCount = 1
        rec.Feature = feat
        features.append(rec)

    feat_list = otTables.FeatureList()
    feat_list.FeatureRecord = features
    feat_list.FeatureCount = len(features)
    table.FeatureList = feat_list

    scripts = []
    for tag in ("DFLT", "latn"):
        srec = otTables.ScriptRecord()
        srec.ScriptTag = tag
        script = otTables.Script()
        default_lang = otTables.DefaultLangSys()
        default_lang.LookupOrder = None
        default_lang.ReqFeatureIndex = 0xFFFF
        default_lang.FeatureIndex = list(range(len(features)))
        default_lang.FeatureCount = len(features)
        script.DefaultLangSys = default_lang
        script.LangSysRecord = []
        script.LangSysCount = 0
        srec.Script = script
        scripts.append(srec)

    script_list = otTables.ScriptList()
    script_list.ScriptRecord = scripts
    script_list.ScriptCount = len(scripts)
    table.ScriptList = script_list

    gsub.table = table
    return gsub


def make_line_metrics(ppem):
    m = E_B_L_C_.SbitLineMetrics()
    m.ascender = int(round(ppem * ASCENT / UPEM))
    m.descender = int(round(ppem * DESCENT / UPEM))
    m.widthMax = ppem
    m.caretSlopeNumerator = 0
    m.caretSlopeDenominator = 0
    m.caretOffset = 0
    m.minOriginSB = 0
    m.minAdvanceSB = 0
    m.maxBeforeBL = m.ascender
    m.minAfterBL = m.descender
    m.pad1 = 0
    m.pad2 = 0
    return m


def build_cbdt_cblc(tt_font, png_by_glyph, ppem):
    cblc = newTable("CBLC")
    cbdt = newTable("CBDT")
    cblc.version = 3.0
    cbdt.version = 3.0

    strike = E_B_L_C_.Strike()
    bsize = E_B_L_C_.BitmapSizeTable()
    strike.bitmapSizeTable = bsize
    bsize.hori = make_line_metrics(ppem)
    bsize.vert = make_line_metrics(ppem)
    bsize.ppemX = ppem
    bsize.ppemY = ppem
    bsize.bitDepth = 32
    bsize.flags = 1  # Horizontal
    bsize.colorRef = 0

    glyph_order = tt_font.getGlyphOrder()
    gid_map = {name: i for i, name in enumerate(glyph_order)}
    entries = sorted(
        ((gid_map[name], name, data) for name, data in png_by_glyph.items() if name in gid_map),
        key=lambda item: item[0],
    )

    bearing_y = int(round(ppem * ASCENT / UPEM))
    cbdt_strike = {}
    subtables = []

    # Group contiguous glyph IDs into Format 1 index subtables for compact CBLC.
    i = 0
    while i < len(entries):
        run = [entries[i]]
        i += 1
        while i < len(entries) and entries[i][0] == run[-1][0] + 1:
            run.append(entries[i])
            i += 1
        sub = E_B_L_C_.eblc_index_sub_table_1(b"", tt_font)
        sub.indexFormat = 1
        sub.imageFormat = 17
        sub.firstGlyphIndex = run[0][0]
        sub.lastGlyphIndex = run[-1][0]
        sub.names = [name for _, name, _ in run]
        subtables.append(sub)

        for _, name, png_bytes in run:
            g = C_B_D_T_.cbdt_bitmap_format_17(b"", tt_font)
            g.metrics = C_B_D_T_.SmallGlyphMetrics()
            g.metrics.height = ppem
            g.metrics.width = ppem
            g.metrics.BearingX = 0
            g.metrics.BearingY = bearing_y
            g.metrics.Advance = ppem
            g.imageData = png_bytes
            cbdt_strike[name] = g

    bsize.startGlyphIndex = entries[0][0] if entries else 0
    bsize.endGlyphIndex = entries[-1][0] if entries else 0
    strike.indexSubTables = subtables
    cblc.strikes = [strike]
    cbdt.strikeData = [cbdt_strike]
    return cblc, cbdt


def build_sbix(glyph_order, png_by_glyph, ppem):
    sbix = newTable("sbix")
    sbix.version = 1
    sbix.flags = 1
    strike = Strike()
    strike.ppem = ppem
    strike.resolution = 72
    strike.glyphs = {}
    for name in glyph_order:
        g = SbixGlyph()
        g.glyphName = name
        data = png_by_glyph.get(name)
        if data is not None:
            g.graphicType = "png "
            g.originOffsetX = 0
            g.originOffsetY = 0
            g.imageData = data
        else:
            g.graphicType = None
            g.imageData = b""
        strike.glyphs[name] = g
    sbix.strikes = {ppem: strike}
    return sbix


def main():
    if len(sys.argv) != 3:
        print("Usage: pack-emoji-ttf.py <manifest.json> <output.ttf>", file=sys.stderr)
        sys.exit(1)

    manifest_path, output_path = sys.argv[1], sys.argv[2]
    with open(manifest_path, "r", encoding="utf-8") as fh:
        spec = json.load(fh)

    ppem = int(spec["ppem"])
    png_dir = spec["pngDir"]
    items = spec["glyphs"]

    cmap = {}
    png_by_glyph = {}
    extra_components = set()
    ligatures_by_first = defaultdict(list)

    # First pass: collect all single-codepoint mappings and sequence component codepoints.
    single_map = {}
    seq_items = []
    for item in items:
        cps = [int(c, 16) for c in item["codepoints"]]
        if not cps:
            continue
        png_path = os.path.join(png_dir, item["png"])
        if not os.path.exists(png_path):
            continue
        with open(png_path, "rb") as pf:
            png_bytes = pf.read()

        if len(cps) == 1:
            cp = cps[0]
            gname = glyph_name_for(cps)
            single_map[cp] = gname
            cmap[cp] = gname
            png_by_glyph[gname] = png_bytes
        else:
            gname = glyph_name_for(cps)
            png_by_glyph[gname] = png_bytes
            seq_items.append((cps, gname))
            for cp in cps:
                extra_components.add(cp)
            # If the sequence is simply [base, 0xFE0F], also map bare [base] when missing!
            if len(cps) == 2 and cps[1] == 0xFE0F and cps[0] not in single_map:
                single_map[cps[0]] = gname
                cmap[cps[0]] = gname

    # Ensure every sequence component codepoint has a glyph in cmap so HarfBuzz/CoreText can form ligatures.
    glyph_order = [".notdef"]
    seen_glyphs = {".notdef"}
    for cp in sorted(extra_components | set(cmap.keys())):
        if cp not in cmap:
            gname = glyph_name_for([cp])
            cmap[cp] = gname
        gname = cmap[cp]
        if gname not in seen_glyphs:
            seen_glyphs.add(gname)
            glyph_order.append(gname)

    for cps, gname in seq_items:
        if gname not in seen_glyphs:
            seen_glyphs.add(gname)
            glyph_order.append(gname)
        first_glyph = cmap[cps[0]]
        rest_glyphs = [cmap[c] for c in cps[1:]]
        ligatures_by_first[first_glyph].append((rest_glyphs, gname))
        # Also allow matching without FE0F in ZWJ / flag / skin-tone sequences if authors omit VS16.
        if 0xFE0F in cps:
            stripped = [c for c in cps if c != 0xFE0F]
            if len(stripped) >= 2:
                ligatures_by_first[cmap[stripped[0]]].append(
                    ([cmap[c] for c in stripped[1:]], gname)
                )

    fb = FontBuilder(UPEM, isTTF=True)
    fb.setupGlyphOrder(glyph_order)
    fb.setupCharacterMap(cmap)

    glyf_table = {name: GlyfGlyph() for name in glyph_order}
    fb.setupGlyf(glyf_table)

    metrics = {}
    for name in glyph_order:
        if name in png_by_glyph:
            metrics[name] = (ADVANCE, 0)
        elif name == ".notdef":
            metrics[name] = (ADVANCE // 2, 0)
        else:
            # Invisible component glyph (ZWJ, VS16, skin tone modifier, tag char, etc.)
            metrics[name] = (0, 0)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=ASCENT, descent=DESCENT)

    family = spec.get("family", "Yuzu Color Emoji")
    ps_name = spec.get("postScriptName", "YuzuColorEmoji")
    fb.setupNameTable(
        {
            "familyName": family,
            "styleName": "Regular",
            "uniqueFontIdentifier": f"1.000;YUZU;{ps_name}",
            "fullName": family,
            "version": "Version 1.000",
            "psName": ps_name,
            "copyright": "Fluent Emoji (MIT, Microsoft) + Twemoji fallback (CC-BY-4.0); assembled for YuzuOS.",
            "licenseDescription": "MIT (Fluent Emoji) and CC-BY-4.0 (Twemoji fallback)",
        }
    )
    fb.setupOS2(
        sTypoAscender=ASCENT,
        sTypoDescender=DESCENT,
        sTypoLineGap=0,
        usWinAscent=ASCENT,
        usWinDescent=abs(DESCENT),
        achVendID="YUZU",
    )
    fb.setupPost()

    tt = fb.font
    tt["GSUB"] = build_gsub(glyph_order, ligatures_by_first)
    cblc, cbdt = build_cbdt_cblc(tt, png_by_glyph, ppem)
    tt["CBLC"] = cblc
    tt["CBDT"] = cbdt
    tt["sbix"] = build_sbix(glyph_order, png_by_glyph, ppem)

    os.makedirs(os.path.dirname(os.path.abspath(output_path)), exist_ok=True)
    tt.save(output_path)
    print(
        f"Assembled {output_path}: {len(glyph_order)} glyphs, {len(png_by_glyph)} color bitmaps, "
        f"{len(cmap)} cmap entries, {sum(len(v) for v in ligatures_by_first.values())} GSUB ligatures "
        f"({os.path.getsize(output_path) / (1024 * 1024):.2f} MB)"
    )


if __name__ == "__main__":
    main()
