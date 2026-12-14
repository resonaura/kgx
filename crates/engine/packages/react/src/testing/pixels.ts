/* SPDX-License-Identifier: Apache-2.0. */
import { inflateSync } from "node:zlib"

export interface Pixels {
  width: number
  height: number
  at(x: number, y: number): [number, number, number, number]
}
export interface DecodedPixels extends Pixels {
  readonly data: Buffer
}

/** Decode the 8-bit, non-interlaced RGBA PNGs produced by the engine's screenshot writer. */
export function decodePixels(png: Buffer): DecodedPixels {
  if (
    png.length < 33 ||
    png.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
    png[24] !== 8 ||
    png[25] !== 6 ||
    png[28] !== 0
  )
    throw new Error("Expected an 8-bit non-interlaced RGBA PNG")
  const width = png.readUInt32BE(16)
  const height = png.readUInt32BE(20)
  const chunks: Buffer[] = []
  for (let offset = 8; offset < png.length;) {
    if (offset + 12 > png.length) throw new Error("Truncated PNG chunk")
    const length = png.readUInt32BE(offset)
    if (length > png.length - offset - 12) throw new Error("Truncated PNG data")
    if (png.toString("latin1", offset + 4, offset + 8) === "IDAT")
      chunks.push(png.subarray(offset + 8, offset + 8 + length))
    offset += 12 + length
  }
  const raw = inflateSync(Buffer.concat(chunks))
  const stride = width * 4
  if (width === 0 || height === 0 || raw.length !== height * (stride + 1))
    throw new Error("Unexpected PNG pixel length")
  const data = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    if (filter > 4) throw new Error("Invalid PNG filter")
    for (let x = 0; x < stride; x++) {
      const byte = raw[y * (stride + 1) + 1 + x]
      const left = x >= 4 ? data[y * stride + x - 4] : 0
      const up = y > 0 ? data[(y - 1) * stride + x] : 0
      const upLeft = x >= 4 && y > 0 ? data[(y - 1) * stride + x - 4] : 0
      const estimate = left + up - upLeft
      const a = Math.abs(estimate - left)
      const b = Math.abs(estimate - up)
      const c = Math.abs(estimate - upLeft)
      const paeth = a <= b && a <= c ? left : b <= c ? up : upLeft
      const predicted =
        filter === 0
          ? 0
          : filter === 1
            ? left
            : filter === 2
              ? up
              : filter === 3
                ? (left + up) >> 1
                : paeth
      data[y * stride + x] = (byte + predicted) & 255
    }
  }
  return {
    width,
    height,
    data,
    at(x, y) {
      const index = y * stride + x * 4
      return [data[index], data[index + 1], data[index + 2], data[index + 3]]
    },
  }
}
