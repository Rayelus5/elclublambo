//! The Windows app of Galaxy Survivor (plan «Galaxy Survivor para Windows», 2026-12-13): one window, in full screen
//! the first time and as the player left it afterwards (window-state), that opens the bundled start page and then the
//! game at galaxysurvivor.es/galaxy. The game itself always comes from the web, so it updates by itself; this shell
//! only changes when its own behaviour does, and then updates itself from the start page (never during a run).
//! - Links for another tab open in the player's browser; the window keeps the game and the payments (nav.rs).
//! - The bridge (bridge.js) gives the game the window's full screen, F11, and the run guard: closing the app during a
//!   run asks first, as the browser does with the tab.
//! - A second launch brings the open window to the front.

mod close;
mod fit;
mod nav;

use close::{decide, Close};
use fit::{fit, visible};
use nav::{new_window, route, Nav};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::ipc::Channel;
use tauri::webview::{NewWindowResponse, PageLoadEvent};
use tauri::{AppHandle, Manager, PhysicalSize, State, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};
use tauri_plugin_opener::OpenerExt;
use tauri_plugin_updater::{Update, UpdaterExt};
use tauri_plugin_window_state::{AppHandleExt, StateFlags};

/// The bridge for the game's page.
const BRIDGE: &str = include_str!("../bridge.js");

/// The loading screen's scene (plan «Pantalla de carga de la app de Windows»), which the bridge draws over the game.
const SCENE: &str = include_str!("../../start/scene.js");

/// The script every page of the window gets: the scene and the bridge in one function, so nothing is left global on
/// any page, with this app's version written in.
fn page_script(version: &str) -> String {
    format!("(function () {{\n{SCENE}\n{BRIDGE}\n}})();\n").replace("__VERSION__", version)
}

/// A run is on in the game: closing asks first.
#[derive(Default)]
struct Guard(AtomicBool);

/// The question «¿Salir del juego?» is on screen: closing again does not ask twice.
#[derive(Default)]
struct Asking(AtomicBool);

/// How long the updater waits for the manifest, or for the whole download, before giving up.
const UPDATE_TIMEOUT: Duration = Duration::from_secs(120);

/// The update the start page found, kept until it asks to install it.
#[derive(Default)]
struct Pending(Mutex<Option<Update>>);

/// How far the update's download has gone, for the start page's bar.
#[derive(Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct Progress {
    downloaded: u64,
    total: Option<u64>,
}

/// The game says whether a run is on (bridge.js `guard`).
#[tauri::command]
fn set_guard(guard: State<'_, Guard>, on: bool) {
    guard.0.store(on, Ordering::SeqCst);
}

/// The start page asks for a newer version of the app: its number, or none.
#[tauri::command]
async fn check_update(app: AppHandle, pending: State<'_, Pending>) -> Result<Option<String>, String> {
    let update = app
        .updater_builder()
        .timeout(UPDATE_TIMEOUT)
        .build()
        .map_err(|e| e.to_string())?
        .check()
        .await
        .map_err(|e| e.to_string())?;
    let version = update.as_ref().map(|u| u.version.clone());
    *pending.0.lock().map_err(|e| e.to_string())? = update;
    Ok(version)
}

/// The start page installs the update it found. On Windows the app closes as the installer starts, and opens again.
#[tauri::command]
async fn install_update(pending: State<'_, Pending>, on_progress: Channel<Progress>) -> Result<(), String> {
    let update = pending
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .take()
        .ok_or_else(|| "no_update".to_string())?;
    let mut downloaded: u64 = 0;
    update
        .download_and_install(
            |chunk, total| {
                downloaded += chunk as u64;
                let _ = on_progress.send(Progress { downloaded, total });
            },
            || {},
        )
        .await
        .map_err(|e| e.to_string())
}

/// Opens a link in the player's browser (or mail app).
fn open_outside(app: &AppHandle, url: &tauri::Url) {
    let _ = app.opener().open_url(url.as_str(), None::<&str>);
}

/// The game's window, with its bridge, its links and its guard.
fn open_main(app: &AppHandle) -> tauri::Result<()> {
    let config = app
        .config()
        .app
        .windows
        .iter()
        .find(|w| w.label == "main")
        .cloned()
        .expect("tauri.conf.json has the main window");
    let script = page_script(env!("CARGO_PKG_VERSION"));
    let on_nav = app.clone();
    let on_new = app.clone();
    let window = WebviewWindowBuilder::from_config(app, &config)?
        .initialization_script(&script)
        // A page that loads (a reload, the start page again) has no run on until the game says so.
        .on_page_load(|window, payload| {
            if matches!(payload.event(), PageLoadEvent::Started) {
                window.state::<Guard>().0.store(false, Ordering::SeqCst);
            }
        })
        .on_navigation(move |url| match route(url) {
            Nav::Stay => true,
            Nav::Outside => {
                open_outside(&on_nav, url);
                false
            }
            Nav::Block => false,
        })
        .on_new_window(move |url, _features| {
            if new_window(&url) == Nav::Outside {
                open_outside(&on_new, &url);
            }
            NewWindowResponse::Deny
        })
        .build()?;
    let handle = window.clone();
    let was_full = AtomicBool::new(window.is_fullscreen().unwrap_or(false));
    window.on_window_event(move |event| match event {
        WindowEvent::CloseRequested { api, .. } => {
            let guard = handle.state::<Guard>().0.load(Ordering::SeqCst);
            match decide(guard, &handle.state::<Asking>().0) {
                Close::Now => {}
                Close::Ask => {
                    api.prevent_close();
                    ask_before_closing(&handle);
                }
                Close::Wait => api.prevent_close(),
            }
        }
        // Only a size the window takes by itself: leaving full screen, or a screen with another scale. A size the
        // player gives it (Snap, an edge dragged) stays as it is.
        WindowEvent::Resized(_) => {
            let full = handle.is_fullscreen().unwrap_or(false);
            if was_full.swap(full, Ordering::SeqCst) && !full {
                keep_on_screen(&handle);
            }
        }
        WindowEvent::ScaleFactorChanged { .. } => keep_on_screen(&handle),
        _ => {}
    });
    keep_on_screen(&window);
    Ok(())
}

/// Out of full screen and not maximized, a window that shows more than its screen's work area shrinks to fit and
/// centres (a laptop at 125 or 150 % scale leaving full screen, or a size saved on a bigger screen).
fn keep_on_screen(window: &WebviewWindow) {
    let busy = |state: tauri::Result<bool>| state.unwrap_or(true);
    if busy(window.is_fullscreen()) || busy(window.is_maximized()) || busy(window.is_minimized()) {
        return;
    }
    let (Ok(outer), Ok(inner)) = (window.outer_size(), window.inner_size()) else {
        return;
    };
    let Ok(Some(monitor)) = window.current_monitor() else {
        return;
    };
    let room = monitor.work_area().size;
    let seen = visible((outer.width, outer.height), (inner.width, inner.height));
    if let Some((width, height)) = fit(seen, (room.width, room.height)) {
        // The size set is the page's; the title bar goes above it.
        let title = seen.1.saturating_sub(inner.height);
        let _ = window.set_size(PhysicalSize::new(width, height.saturating_sub(title)));
        let _ = window.center();
    }
}

/// During a run: «¿Salir del juego?» (the owner, 2026-12-13). «Salir» closes; «Seguir jugando» leaves it as it was.
/// The window comes to the front first, so the question never hides behind another program.
fn ask_before_closing(window: &WebviewWindow) {
    let _ = window.unminimize();
    let _ = window.set_focus();
    let leaving = window.clone();
    window
        .dialog()
        .message("Estás en una incursión")
        .title("¿Salir del juego?")
        .kind(MessageDialogKind::Warning)
        .buttons(MessageDialogButtons::OkCancelCustom(
            "Salir".into(),
            "Seguir jugando".into(),
        ))
        .parent(window)
        .show(move |leave| {
            leaving.state::<Asking>().0.store(false, Ordering::SeqCst);
            if leave {
                let _ = leaving.app_handle().save_window_state(StateFlags::all());
                leaving.state::<Guard>().0.store(false, Ordering::SeqCst);
                let _ = leaving.close();
            }
        });
}

/// Starts the app.
pub fn run() {
    tauri::Builder::default()
        // First: a second launch only brings this one to the front.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.show();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(
            tauri_plugin_opener::Builder::new()
                .open_js_links_on_click(false)
                .build(),
        )
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .manage(Guard::default())
        .manage(Asking::default())
        .manage(Pending::default())
        .invoke_handler(tauri::generate_handler![set_guard, check_update, install_update])
        .setup(|app| {
            open_main(app.handle())?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("Galaxy Survivor could not start");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_page_script_wraps_the_scene_and_the_bridge_with_the_version() {
        let script = page_script("1.2.3");
        assert!(script.starts_with("(function () {"));
        assert!(script.trim_end().ends_with("})();"));
        assert!(script.contains("var galaxyScene"));
        assert!(script.contains("galaxyDesktop"));
        assert!(script.find("var galaxyScene") < script.find("galaxyDesktop"));
        assert!(script.contains("'1.2.3'"));
        assert!(!script.contains("__VERSION__"));
    }
}
