use super::*;

#[test]
fn accelerators_follow_the_platform() {
    assert_eq!(keystroke("CmdOrCtrl+Shift+N", true).unwrap(), "cmd-shift-n");
    assert_eq!(
        keystroke("CmdOrCtrl+Shift+N", false).unwrap(),
        "ctrl-shift-n"
    );
    assert_eq!(keystroke("Alt+F4", false).unwrap(), "alt-f4");
    assert_eq!(keystroke("Ctrl+PageDown", true).unwrap(), "ctrl-pagedown");
    assert_eq!(keystroke("CmdOrCtrl+Plus", true).unwrap(), "cmd-+");
    assert_eq!(keystroke("Super+K", false).unwrap(), "super-k");
    for bad in [
        "",
        "Cmd+",
        "Ctrl+Ctrl+A",
        "Hyper+A",
        "Ctrl+F25",
        "Ctrl+AB",
        "Cmd+K",
    ] {
        let mac = bad != "Cmd+K";
        assert!(keystroke(bad, mac).is_err(), "{bad} was accepted");
    }
}

#[test]
fn parse_takes_menus_at_the_top_and_bounds_the_rest() {
    let menus = parse(
        r#"[{"type":"role","role":"appMenu"},
            {"type":"submenu","label":"File","items":[
              {"type":"item","id":"new","label":"New","accelerator":"CmdOrCtrl+N"},
              {"type":"separator"},{"type":"role","role":"quit"}]}]"#,
    )
    .unwrap();
    assert_eq!(menus.len(), 2);
    for bad in [
        r#"[{"type":"item","id":"a","label":"A"}]"#,
        r#"[{"type":"role","role":"quit"}]"#,
        r#"[{"type":"submenu","label":"F","items":[{"type":"role","role":"toggleDevTools"}]}]"#,
        r#"[{"type":"submenu","label":"F","items":[{"type":"item","id":"a","label":"A","click":1}]}]"#,
        r#"[{"type":"submenu","label":"F","items":[{"type":"item","id":"","label":"A"}]}]"#,
        r#"[{"type":"submenu","label":"F","items":[{"type":"submenu","label":"2","items":[{"type":"submenu","label":"3","items":[{"type":"submenu","label":"4","items":[{"type":"submenu","label":"5","items":[]}]}]}]}]}]"#,
    ] {
        assert!(parse(bad).is_err(), "{bad} was accepted");
    }
}

#[cfg(target_os = "macos")]
#[test]
fn roles_expand_and_items_carry_their_accelerators() {
    let entries = parse(
        r#"[{"type":"role","role":"editMenu"},
            {"type":"submenu","label":"File","items":[
              {"type":"item","id":"new","label":"New","accelerator":"CmdOrCtrl+N"},
              {"type":"item","id":"off","label":"Off","enabled":false}]}]"#,
    )
    .unwrap();
    let (menus, bindings) = mac::build(&entries).unwrap();
    assert_eq!(menus[0].name.as_ref(), "Edit");
    assert_eq!(menus[0].items.len(), 7);
    assert_eq!(menus[1].name.as_ref(), "File");
    // AppKit re-enables any item whose action has a handler; a disabled one has none.
    match &menus[1].items[1] {
        kgx::MenuItem::Action {
            disabled, action, ..
        } => {
            assert!(*disabled);
            assert!(action.as_any().downcast_ref::<mac::Unavailable>().is_some());
        }
        _ => panic!("The disabled item is not an action."),
    }
    assert_eq!(bindings.len(), 1);
}
