/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */
import ExpoModulesCore

/// Blur that grows, and lists that fade at their ends. The system has neither to offer.
public final class KgxGlassModule: Module {
  public func definition() -> ModuleDefinition {
    Name("KgxGlass")
    Constant("blurs") { true }

    View(ProgressiveView.self) {
      Prop("sigma") { (view: ProgressiveView, value: Double) in view.sigma = value }
      Prop("start") { (view: ProgressiveView, value: Double) in view.start = value }
      Prop("fromTop") { (view: ProgressiveView, value: Bool) in view.fromTop = value }
      Prop("dark") { (view: ProgressiveView, value: Bool) in view.dark = value }
      OnViewDidUpdateProps { (view: ProgressiveView) in view.build() }
    }

    View(FadeView.self) {
      Prop("size") { (view: FadeView, value: Double) in view.size = value }
      Prop("atStart") { (view: FadeView, value: Bool) in view.atStart = value }
      Prop("atEnd") { (view: FadeView, value: Bool) in view.atEnd = value }
      OnViewDidUpdateProps { (view: FadeView) in view.fade() }
    }
  }
}
