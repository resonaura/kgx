# KazumiGX runtime attribution

The Rust runtime incorporates GPUI from [Zed](https://github.com/zed-industries/zed/tree/main/crates/gpui)
and changes from the upstream revisions recorded in [UPSTREAM.json](../../../UPSTREAM.json).
The original license texts and per-crate notices apply. The notices for the JavaScript
bindings are in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

- [GPUI input example](https://github.com/zed-industries/zed/blob/main/crates/gpui/examples/input.rs)
- [GPUI macOS pasteboard](https://github.com/zed-industries/zed/blob/65f7412a0265552b06ce122655369d6cc7381dd6/crates/gpui/src/platform/mac/platform.rs#L1060-L1110)
- GPU surfaces and compositing build on [GPUI Community Edition](https://github.com/gpui-ce/gpui-ce/commit/6d043b22e477),
  including its [surface rendering](https://github.com/gpui-ce/gpui-ce/pull/78) and
  [texture support](https://github.com/gpui-ce/gpui-ce/pull/121).
- The dispatch between layout algorithms in `crates/kgx/src/taffy/tree.rs` follows `taffy_tree.rs` of
  [Taffy](https://github.com/DioxusLabs/taffy) 0.13 (MIT, by its authors).
