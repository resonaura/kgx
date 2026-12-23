/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
package dev.kazumigx.watch

import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.ProvidableCompositionLocal
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.TextUnit

/**
 * The colours of a KGX theme on a wrist. [StandardWatchTheme] is in `Tokens.kt`; an app with a
 * theme of its own writes another with `@kgx/watch`.
 */
@Immutable
public data class WatchTheme(
  val accent: Color,
  val accentForeground: Color,
  val textPrimary: Color,
  val textSecondary: Color,
  val success: Color,
  val warning: Color,
  val critical: Color,
  val tile: Color,
  val tilePressed: Color,
)

public val LocalWatchTheme: ProvidableCompositionLocal<WatchTheme> =
  staticCompositionLocalOf { StandardWatchTheme }

/** The watch is in the ambient mode: few pixels are lit and nothing moves. */
public val LocalWatchAmbient: ProvidableCompositionLocal<Boolean> = staticCompositionLocalOf { false }

@Composable
public fun WatchThemed(
  theme: WatchTheme = StandardWatchTheme,
  ambient: Boolean = false,
  content: @Composable () -> Unit,
) {
  CompositionLocalProvider(
    LocalWatchTheme provides theme,
    LocalWatchAmbient provides ambient,
    content = content,
  )
}

/** What became of the last thing that a person did. It is never only a colour. */
public sealed interface WatchNote {
  public val text: String

  public data class Working(override val text: String) : WatchNote

  public data class Done(override val text: String) : WatchNote

  public data class Trouble(override val text: String) : WatchNote
}

internal val WatchNote.sign: String
  get() = when (this) {
    is WatchNote.Working -> "…"
    is WatchNote.Done -> "✓"
    is WatchNote.Trouble -> "!"
  }

internal fun WatchNote.color(theme: WatchTheme): Color = when (this) {
  is WatchNote.Working -> theme.textSecondary
  is WatchNote.Done -> theme.success
  is WatchNote.Trouble -> theme.warning
}

@Composable
internal fun WatchText(
  text: String,
  size: TextUnit,
  color: Color,
  modifier: Modifier = Modifier,
  weight: FontWeight = FontWeight.Normal,
  align: TextAlign = TextAlign.Start,
  lines: Int = 1,
) {
  BasicText(
    text = text,
    modifier = modifier,
    style = TextStyle(color = color, fontSize = size, fontWeight = weight, textAlign = align),
    maxLines = lines,
    overflow = TextOverflow.Ellipsis,
  )
}
