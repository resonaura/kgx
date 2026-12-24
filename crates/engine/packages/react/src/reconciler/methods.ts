/* SPDX-License-Identifier: Apache-2.0. */
import type { Container, ImgInstance, Instance } from "../types/host.js"

/** What a ref to an element of the engine can do. */
export function attachHostMethods(instance: Instance, container: Container): void {
  if (instance.scrollIntoView) return
  instance.scrollIntoView = () => {
    container.nativeRenderer.scrollIntoView?.(instance.id)
  }
  instance.getBoundingClientRect = () => ({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    ...container.nativeRenderer.getElementBounds?.(instance.id),
  })
  // Boxes take the focus by themselves where a person can go to them.
  if (instance.type === "input" || instance.type === "textarea") {
    instance.focus = () => {
      container.nativeRenderer.focusElement?.(instance.id)
    }
  }
  if (instance.type !== "img") return
  const img = instance as ImgInstance
  img.setImage = (bytes) => {
    container.nativeRenderer.setImage?.(img.id, bytes as Buffer)
  }
  img.setImagePixels = (width, height, pixels, options) => {
    container.nativeRenderer.setImagePixels?.(
      img.id,
      width,
      height,
      pixels as Buffer,
      options?.format,
    )
  }
}
