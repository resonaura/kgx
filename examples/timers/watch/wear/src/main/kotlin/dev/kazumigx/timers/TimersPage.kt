// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
package dev.kazumigx.timers

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.painter.Painter
import dev.kazumigx.watch.WatchDial
import dev.kazumigx.watch.WatchPage
import dev.kazumigx.watch.WatchTile
import kotlin.math.roundToInt
import kotlinx.coroutines.delay

/** The timers on a wrist: a tap starts and pauses, `more` opens the length for the crown. */
@Composable
fun TimersPage(
  glance: TimerGlance,
  icon: Painter,
  onSend: (TimerOrder) -> Unit,
  now: () -> Double = { System.currentTimeMillis().toDouble() },
) {
  var opened by remember { mutableStateOf<String?>(null) }
  val running = glance.timers.any { it.phaseAt(now()) == TimerPhase.Running }
  // Drawn again every second only while something runs.
  val time by produceState(now(), running, glance) {
    value = now()
    while (running) {
      delay(1000)
      value = now()
    }
  }
  val timer = glance.timers.firstOrNull { it.id == opened }
  if (timer == null) {
    WatchPage("Timers") {
      items(glance.timers.size) { index ->
        val item = glance.timers[index]
        WatchTile(
          icon,
          item.name,
          item.wordsAt(time),
          on = item.phaseAt(time) == TimerPhase.Running,
          onPress = { onSend(item.nextAt(now())) },
          onMore = { opened = item.id },
        )
      }
    }
    return
  }
  BackHandler { opened = null }
  WatchDial(
    title = timer.name,
    value = (timer.length / 60_000).toFloat(),
    range = 1f..180f,
    turn = { value, clicks -> (value + clicks).coerceIn(1f, 180f) },
    format = { "${it.roundToInt()} min" },
    onSettled = { minutes ->
      onSend(TimerOrder(timer.id, TimerWant.Length, minutes.roundToInt() * 60_000.0))
    },
  )
}
