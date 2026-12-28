/* SPDX-License-Identifier: Apache-2.0. Copyright © 2026 Andrii Vynohradov. */

declare module '*.css';
declare module '*.ttf?url' {
  const url: string;
  export default url;
}
