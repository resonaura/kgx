/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
package dev.kazumigx.watch

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.defaultMinSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/**
 * A thing and how it is, as large as the wrist is wide. A tap does what it says; [onMore] opens the
 * rest and is a button of its own, so that a tap is never a guess.
 */
@Composable
public fun WatchTile(
  icon: Painter,
  title: String,
  detail: String,
  modifier: Modifier = Modifier,
  on: Boolean = false,
  ready: Boolean = true,
  note: WatchNote? = null,
  /** What a tap does, for somebody who does not see it. */
  hint: String? = null,
  onPress: (() -> Unit)? = null,
  onMore: (() -> Unit)? = null,
) {
  val theme = LocalWatchTheme.current
  val ambient = LocalWatchAmbient.current
  val shape = RoundedCornerShape(WatchSize.tileRadius)
  val press = onPress?.takeIf { ready }
  Row(
    verticalAlignment = Alignment.CenterVertically,
    modifier = modifier
      .fillMaxWidth()
      .heightIn(min = WatchSize.tileHeight)
      .clip(shape)
      // In the ambient mode most of the display is off: a lit tile would stay in the glass.
      .then(
        if (ambient) Modifier.border(1.dp, theme.tilePressed, shape)
        else Modifier.background(if (on) theme.tilePressed else theme.tile)
      ),
  ) {
    Row(
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(WatchSize.inset),
      modifier = Modifier
        .weight(1f)
        .then(if (press == null) Modifier else Modifier.clickable(onClick = press))
        .clearAndSetSemantics {
          contentDescription = title
          stateDescription = note?.text ?: detail
          if (press != null) {
            role = Role.Button
            onClick(label = hint) { press(); true }
          }
        }
        .alpha(if (ready) 1f else 0.6f)
        .padding(horizontal = WatchSize.inset, vertical = 6.dp),
    ) {
      WatchIcon(icon, if (on && !ambient) theme.accent else theme.textSecondary)
      Column {
        WatchText(title, WatchSize.text, theme.textPrimary, weight = FontWeight.SemiBold, lines = 2)
        if (note != null) {
          WatchText("${note.sign} ${note.text}", WatchSize.caption, note.color(theme), lines = 2)
        } else if (detail.isNotEmpty()) {
          WatchText(detail, WatchSize.caption, theme.textSecondary)
        }
      }
    }
    if (onMore != null) {
      Box(
        contentAlignment = Alignment.Center,
        modifier = Modifier
          .defaultMinSize(minWidth = WatchSize.target, minHeight = WatchSize.tileHeight)
          .clickable(role = Role.Button, onClick = onMore)
          .semantics { contentDescription = "More about $title" },
      ) {
        WatchText("›", WatchSize.title, theme.textSecondary, Modifier.clearAndSetSemantics {})
      }
    }
  }
}

@Composable
internal fun WatchIcon(icon: Painter, color: Color) {
  androidx.compose.foundation.Image(
    painter = icon,
    contentDescription = null,
    colorFilter = androidx.compose.ui.graphics.ColorFilter.tint(color),
    modifier = Modifier.size(WatchSize.icon),
  )
}
