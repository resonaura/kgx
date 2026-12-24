/* SPDX-License-Identifier: Apache-2.0. */

import { createElement, type ReactNode } from "react"
import type { KgxWindow } from "@kgx/react"

export interface Scene {
  readonly name: string
  readonly start: ReactNode
  step(window: KgxWindow, index: number): void
}

const WORDS = ["Kitchen", "Hallway", "Reading lamp", "Blinds", "Thermostat", "Camera"]
export const word = (index: number) => WORDS[index % WORDS.length] ?? ""

export interface Look {
  readonly page: string
  readonly card: string
  readonly text: string
  readonly line: string
}
export const DARK: Look = { page: "#101114", card: "#1c1e24", text: "#f2f3f5", line: "#2c2f38" }
export const LIGHT: Look = { page: "#f4f5f7", card: "#ffffff", text: "#15171c", line: "#d9dce3" }

export const box = (key: number | string, style: object, ...children: ReactNode[]) =>
  createElement("div", { key, style }, ...children)
export const fill = { display: "flex", width: "100%", height: "100%" } as const
