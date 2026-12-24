// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
package dev.kazumigx.glass

import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Glass, blur that grows, and lists that fade at their ends. Lengths are in density-independent pixels. */
class KgxGlassModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KgxGlass")
    Constant("blurs") { Build.VERSION.SDK_INT >= Build.VERSION_CODES.S }

    View(SourceView::class) {}

    View(BackdropView::class) {
      Prop("sigma") { view: BackdropView, value: Float -> view.sigma = value }
      Prop("cornerRadius") { view: BackdropView, value: Float -> view.cornerRadius = value }
      Prop("bevel") { view: BackdropView, value: Float -> view.bevel = value }
      Prop("refraction") { view: BackdropView, value: Float -> view.refraction = value }
      Prop("dispersion") { view: BackdropView, value: Float -> view.dispersion = value }
      Prop("saturation") { view: BackdropView, value: Float -> view.saturation = value }
      OnViewDidUpdateProps { view: BackdropView -> view.invalidate() }
    }

    View(ProgressiveView::class) {
      Prop("sigma") { view: ProgressiveView, value: Float -> view.sigma = value }
      Prop("start") { view: ProgressiveView, value: Float -> view.start = value }
      Prop("fromTop") { view: ProgressiveView, value: Boolean -> view.fromTop = value }
      OnViewDidUpdateProps { view: ProgressiveView -> view.invalidate() }
    }

    View(FadeView::class) {
      Prop("size") { view: FadeView, value: Float -> view.size = value }
      Prop("atStart") { view: FadeView, value: Boolean -> view.atStart = value }
      Prop("atEnd") { view: FadeView, value: Boolean -> view.atEnd = value }
      OnViewDidUpdateProps { view: FadeView -> view.fade() }
    }
  }
}
