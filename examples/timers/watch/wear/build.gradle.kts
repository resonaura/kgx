// SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov.
plugins {
  id("com.android.library")
  id("org.jetbrains.kotlin.plugin.compose")
  id("org.jetbrains.kotlin.plugin.serialization")
}

android {
  namespace = "dev.kazumigx.timers"
  compileSdk { version = release(37) { minorApiLevel = 1 } }
  defaultConfig { minSdk = 30 }
  buildFeatures { compose = true }
}

dependencies {
  implementation(project(":kgx-watch"))
  implementation("androidx.activity:activity-compose:1.12.0")
  implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.9.0")
  testImplementation(kotlin("test-junit"))
}

tasks.withType<Test>().configureEach {
  val vectors = file("../vectors.json")
  inputs.file(vectors)
  systemProperty("kgx.vectors", vectors.path)
}
