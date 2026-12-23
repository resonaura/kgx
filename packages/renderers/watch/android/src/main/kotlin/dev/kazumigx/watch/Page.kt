/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
package dev.kazumigx.watch

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState

/** A round display cuts the corners: this much on each side is not for text. */
@Composable
private fun sideInset() = with(LocalConfiguration.current) {
  if (isScreenRound) (screenWidthDp * 0.052f).dp else 4.dp
}

/** A list of tiles that the crown scrolls, with how old it is on top when that matters. */
@Composable
public fun WatchPage(
  title: String,
  modifier: Modifier = Modifier,
  age: String? = null,
  content: ScalingLazyListScope.() -> Unit,
) {
  val side = sideInset()
  // The list takes the crown and the bezel by itself while it is on the screen.
  ScalingLazyColumn(
    state = rememberScalingLazyListState(),
    modifier = modifier.fillMaxSize().background(Color.Black),
    contentPadding = PaddingValues(horizontal = side, vertical = 32.dp),
    verticalArrangement = Arrangement.spacedBy(WatchSize.gap),
  ) {
    item { WatchHeading(title) }
    if (age != null) item { WatchAge(age) }
    content()
  }
}

/** Says that a picture is old. A sign and words, and not only a paler colour. */
@Composable
public fun WatchAge(text: String, modifier: Modifier = Modifier) {
  WatchText(
    "↺ $text",
    WatchSize.caption,
    LocalWatchTheme.current.warning,
    modifier.fillMaxWidth().padding(vertical = 4.dp),
    align = TextAlign.Center,
    lines = 2,
  )
}

/** The name of a page or of a part of it. */
@Composable
public fun WatchHeading(text: String, modifier: Modifier = Modifier) {
  WatchText(
    text,
    WatchSize.caption,
    LocalWatchTheme.current.textSecondary,
    modifier.fillMaxWidth().padding(top = WatchSize.gap).semantics { heading() },
    weight = FontWeight.SemiBold,
    align = TextAlign.Center,
    lines = 2,
  )
}

/** What a person has to say yes to. The answer that changes nothing comes to the finger first. */
@Composable
public fun WatchAsk(title: String, yes: String, onYes: () -> Unit, onNo: () -> Unit) {
  val theme = LocalWatchTheme.current
  Column(
    verticalArrangement = Arrangement.spacedBy(WatchSize.gap, Alignment.CenterVertically),
    modifier = Modifier
      .fillMaxSize()
      .background(Color.Black)
      .padding(horizontal = sideInset() + WatchSize.inset),
  ) {
    WatchText(
      title,
      WatchSize.text,
      theme.textPrimary,
      Modifier.fillMaxWidth().padding(bottom = WatchSize.gap),
      align = TextAlign.Center,
      lines = 3,
    )
    Answer("Cancel", theme.textPrimary, theme.tile, onNo)
    Answer(yes, theme.accentForeground, theme.accent, onYes)
  }
}

@Composable
private fun Answer(text: String, color: Color, fill: Color, onClick: () -> Unit) {
  Box(
    contentAlignment = Alignment.Center,
    modifier = Modifier
      .fillMaxWidth()
      .heightIn(min = WatchSize.target)
      .clip(RoundedCornerShape(WatchSize.tileRadius))
      .background(fill)
      .clickable(role = Role.Button, onClick = onClick),
  ) {
    WatchText(text, WatchSize.text, color, weight = FontWeight.SemiBold)
  }
}
