/* SPDX-License-Identifier: Apache-2.0. */
import * as api from "@kgx/react"
import * as direct from "@kgx/react/portable"

if (api.createRoot !== direct.createRoot || api.KazumiGXContext !== direct.KazumiGXContext)
  throw new Error("The VM condition selected a different React surface or context")
Reflect.set(globalThis, "KazumiGXPortable", api)
