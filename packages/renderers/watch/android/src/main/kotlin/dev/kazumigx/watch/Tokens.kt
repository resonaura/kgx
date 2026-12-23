/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
// Written by @kgx/watch from the theme. Do not edit.
package dev.kazumigx.watch

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** The theme `base`. */
public val StandardWatchTheme: WatchTheme = WatchTheme(
  accent = Color(0xFFD5DFEA),
  accentForeground = Color(0xFF111922),
  textPrimary = Color(0xFFF0F3F7),
  textSecondary = Color(0xFFB2BCCB),
  success = Color(0xFF10B981),
  warning = Color(0xFFF59E0B),
  critical = Color(0xFFEF4444),
  tile = Color(0x24FFFFFF),
  tilePressed = Color(0x3DFFFFFF),
)

internal object WatchSize {
  val tileRadius = 18.dp
  val tileHeight = 56.dp
  val gap = 6.dp
  val inset = 10.dp
  val title = 16.sp
  val text = 15.sp
  val caption = 13.sp
  val value = 34.sp
  val icon = 20.dp
  val target = 44.dp
}
