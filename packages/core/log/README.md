# @kgx/log

Unified per-module logger for KazumiGX, matching Haus's terminal log format:

```text
22:45:12.034  INF  [kgx]        created native window
22:45:12.118  WRN  [materials]  Windows acrylic fallback unavailable — dwm down
```

- **Zero dependencies**, safe in Node, Bun, browsers, and React Native.
- **256-color ANSI** badges (`DBG`, `INF`, `WRN`, `ERR`) and deterministic per-module colors on
  terminals; plain text automatically in browsers, `VITEST`, `NO_COLOR`, or `TERM=dumb`.
- **Environment variables:** `KGX_LOG_LEVEL` (`debug | info | warn | error | silent`) and
  `KGX_LOG_COLOR` (`0 | 1 | false | true | never | always`).
- **Redaction & throttling:** strips bearer tokens, passwords, and secrets; keeps lines
  single-line; provides `warnThrottled`, `child`, in-memory ring-buffer history
  (`getLogHistory`), live subscriptions (`subscribeLogs`), and `configureLogger`.
