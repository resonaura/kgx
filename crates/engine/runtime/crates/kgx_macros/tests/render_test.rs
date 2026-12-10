#[test]
fn test_derive_render() {
    use kgx_macros::Render;

    #[derive(Render)]
    struct _Element;
}
