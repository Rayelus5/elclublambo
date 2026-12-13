// The app's own commands get permissions of their own (allow-set-guard, allow-check-update, allow-install-update), so
// the capabilities can give the game's host only the run guard and the local start page only the updates.
fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
            "set_guard",
            "check_update",
            "install_update",
        ])),
    )
    .expect("tauri-build failed");
}
