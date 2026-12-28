package app.day24.glass

import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class Day24GlassModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Day24Glass")
    View(GlassDockView::class) {
      Prop("targetTag") { view: GlassDockView, tag: Int? -> view.setTargetTag(tag) }
      Prop("panelWidth") { view: GlassDockView, value: Float -> view.setPanelWidth(value) }
      Prop("blurRadius") { view: GlassDockView, value: Float -> view.setBlurRadius(value) }
      Prop("dark") { view: GlassDockView, value: Boolean -> view.setDark(value) }
      Prop("tintColor") { view: GlassDockView, value: String -> view.setTintColor(value) }
      Prop("mode") { view: GlassDockView, value: String -> view.setMode(value) }
    }
  }
}
