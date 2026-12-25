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
  // As on a page: a field takes the focus, and so does a box that has a place in the order of Tab
  // or a negative one. Of another box the engine would wait for ever to become such.
  instance.focus = () => {
    const field = instance.type === "input" || instance.type === "textarea"
    if (field || instance.props.tabIndex !== undefined) {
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
