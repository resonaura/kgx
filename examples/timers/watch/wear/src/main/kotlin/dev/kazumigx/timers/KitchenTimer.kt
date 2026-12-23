// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
package dev.kazumigx.timers

import java.util.Locale
import kotlin.math.ceil
import kotlin.math.max
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
enum class TimerPhase {
  @SerialName("ready") Ready,
  @SerialName("running") Running,
  @SerialName("paused") Paused,
  @SerialName("done") Done,
}

@Serializable
enum class TimerWant {
  @SerialName("run") Run,
  @SerialName("pause") Pause,
  @SerialName("reset") Reset,
  @SerialName("length") Length,
}

/** What the watch asks for. The phone decides and answers with the timers as they are then. */
@Serializable
data class TimerOrder(val id: String, val want: TimerWant, val length: Double? = null)

@Serializable
data class TimerGlance(val v: Int, val timers: List<KitchenTimer>)

/** A timer as `src/timers.ts` tells it. `watch/vectors.json` holds both to the same answers. */
@Serializable
data class KitchenTimer(
  val id: String,
  val name: String,
  /** Milliseconds, like every time here. */
  val length: Double,
  val left: Double,
  val endsAt: Double? = null,
) {
  fun leftAt(now: Double): Double = max(0.0, endsAt?.minus(now) ?: left)

  fun phaseAt(now: Double): TimerPhase {
    val rest = leftAt(now)
    return when {
      rest == 0.0 -> TimerPhase.Done
      endsAt != null -> TimerPhase.Running
      rest == length -> TimerPhase.Ready
      else -> TimerPhase.Paused
    }
  }

  fun nextAt(now: Double): TimerOrder = TimerOrder(
    id,
    when (phaseAt(now)) {
      TimerPhase.Ready, TimerPhase.Paused -> TimerWant.Run
      TimerPhase.Running -> TimerWant.Pause
      TimerPhase.Done -> TimerWant.Reset
    },
  )

  fun wordsAt(now: Double): String {
    val rest = clock(leftAt(now))
    return when (phaseAt(now)) {
      TimerPhase.Ready -> "Ready, $rest"
      TimerPhase.Running -> "Running, $rest"
      TimerPhase.Paused -> "Paused, $rest"
      TimerPhase.Done -> "Done"
    }
  }
}

fun clock(milliseconds: Double): String {
  val seconds = ceil(milliseconds / 1000).toInt()
  val hours = seconds / 3600
  val minutes = seconds / 60 % 60
  return if (hours > 0) String.format(Locale.ROOT, "%d:%02d:%02d", hours, minutes, seconds % 60)
  else String.format(Locale.ROOT, "%d:%02d", minutes, seconds % 60)
}
