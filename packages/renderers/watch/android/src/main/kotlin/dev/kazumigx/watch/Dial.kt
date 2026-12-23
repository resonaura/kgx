/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
package dev.kazumigx.watch

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.rotary.onRotaryScrollEvent
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlin.math.abs
import kotlinx.coroutines.delay

/** How far the bezel or the crown turns for one step, in the pixels that Wear OS reports. */
private const val CLICK = 48f

/** How long it has to be still. */
private const val QUIET_MS = 350L

/**
 * A value that the crown or the bezel turns. The ring follows at once; [onSettled] is called when
 * the crown has been still for a moment, with where it stopped and with nothing in between.
 *
 * [turn] gives the value after some clicks, so the steps and the ends are those of the app.
 */
@Composable
public fun WatchDial(
  title: String,
  value: Float,
  range: ClosedFloatingPointRange<Float>,
  turn: (value: Float, clicks: Int) -> Float,
  format: (Float) -> String,
  onSettled: (Float) -> Unit,
  modifier: Modifier = Modifier,
  ready: Boolean = true,
  note: WatchNote? = null,
) {
  val theme = LocalWatchTheme.current
  val haptics = LocalHapticFeedback.current
  val focus = remember { FocusRequester() }
  val settled by rememberUpdatedState(onSettled)
  var turned by remember { mutableFloatStateOf(value) }
  var rest by remember { mutableFloatStateOf(0f) }
  var pending by remember { mutableStateOf(false) }

  fun move(clicks: Int) {
    val next = turn(turned, clicks)
    if (next == turned) return
    turned = next
    pending = true
    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
  }

  // Something else moved it. A crown that turns now wins.
  LaunchedEffect(value) { if (!pending) turned = value }
  LaunchedEffect(turned, pending) {
    if (!pending) return@LaunchedEffect
    delay(QUIET_MS)
    pending = false
    settled(turned)
  }
  // Leaving the page right after a turn still means the turn.
  DisposableEffect(Unit) { onDispose { if (pending) settled(turned) } }
  LaunchedEffect(Unit) { focus.requestFocus() }

  val length = range.endInclusive - range.start
  val part = if (length > 0) ((turned - range.start) / length).coerceIn(0f, 1f) else 0f
  Box(
    contentAlignment = Alignment.Center,
    modifier = modifier
      .fillMaxSize()
      .onRotaryScrollEvent { event ->
        if (!ready) return@onRotaryScrollEvent false
        rest += event.verticalScrollPixels
        val clicks = (rest / CLICK).toInt()
        if (abs(clicks) > 0) {
          rest -= clicks * CLICK
          move(clicks)
        }
        true
      }
      .focusRequester(focus)
      .focusable()
      .clearAndSetSemantics {
        contentDescription = title
        stateDescription = listOfNotNull(format(turned), note?.text).joinToString()
        progressBarRangeInfo = ProgressBarRangeInfo(turned, range)
        if (ready) {
          setProgress { wanted ->
            move(if (wanted > turned) 1 else -1)
            true
          }
        }
      },
  ) {
    // Along the edge of a round display and inside the corners of a square one.
    Canvas(Modifier.fillMaxSize().padding(8.dp)) {
      val width = 8.dp.toPx()
      val side = size.minDimension - width
      val corner = Offset((size.width - side) / 2, (size.height - side) / 2)
      val stroke = Stroke(width, cap = StrokeCap.Round)
      drawArc(theme.tile, 135f, 270f, false, corner, Size(side, side), style = stroke)
      if (part > 0f) {
        drawArc(theme.accent, 135f, 270f * part, false, corner, Size(side, side), style = stroke)
      }
    }
    Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(28.dp)) {
      WatchText(format(turned), WatchSize.value, theme.textPrimary, weight = FontWeight.SemiBold)
      WatchText(
        note?.let { "${it.sign} ${it.text}" } ?: title,
        WatchSize.caption,
        note?.color(theme) ?: theme.textSecondary,
        align = TextAlign.Center,
        lines = 2,
      )
    }
  }
}
