// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
package dev.kazumigx.timers

import java.io.File
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertTrue
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

class VectorTest {
  @Serializable
  private data class Vector(
    val now: Double,
    val timer: KitchenTimer,
    val phase: TimerPhase,
    val words: String,
    val next: TimerOrder,
  )

  @Test
  fun answersAsTheReferenceDoes() {
    val file = File(System.getProperty("kgx.vectors") ?: "../vectors.json")
    val vectors = Json.decodeFromString<List<Vector>>(file.readText())
    assertTrue(vectors.isNotEmpty())
    for ((now, timer, phase, words, next) in vectors) {
      assertEquals(phase, timer.phaseAt(now), words)
      assertEquals(words, timer.wordsAt(now))
      assertEquals(next, timer.nextAt(now), words)
    }
  }
}
