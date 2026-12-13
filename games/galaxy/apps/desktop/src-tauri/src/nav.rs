//! Where a page may go inside the app window (plan «Galaxy Survivor para Windows»). The window holds the local start
//! page and the game, and any https page the game sends it to in the same window: Stripe's redirect methods and a
//! bank's 3-D Secure leave and come back with the session's cookie, so they must stay. Every link meant for another
//! tab (`target=_blank`, `window.open`: Discord, the news, the legal pages) opens in the player's own browser, and
//! anything else (a script URL, a file) goes nowhere.

use tauri::Url;

/// What the window does with an address.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Nav {
    /// The window goes there.
    Stay,
    /// The player's browser (or mail app) opens it; the window stays where it is.
    Outside,
    /// Nothing happens.
    Block,
}

/// Where Tauri serves the bundled start page on Windows.
const LOCAL_HOST: &str = "tauri.localhost";

fn local(url: &Url) -> bool {
    url.scheme() == "http" && url.host_str() == Some(LOCAL_HOST)
}

/// A page moving the window itself somewhere.
pub fn route(url: &Url) -> Nav {
    match url.scheme() {
        // The game, and any https page it sends the window to: Stripe's redirects and the bank's 3-D Secure.
        "https" => Nav::Stay,
        "http" if local(url) => Nav::Stay,
        "about" if url.as_str() == "about:blank" => Nav::Stay,
        "http" | "mailto" => Nav::Outside,
        _ => Nav::Block,
    }
}

/// A page asking for a new window (a link to another tab, `window.open`).
pub fn new_window(url: &Url) -> Nav {
    match url.scheme() {
        "http" if local(url) => Nav::Block,
        "https" | "http" | "mailto" => Nav::Outside,
        _ => Nav::Block,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn url(s: &str) -> Url {
        Url::parse(s).expect("a valid URL")
    }

    #[test]
    fn the_start_page_and_the_game_stay_in_the_window() {
        assert_eq!(route(&url("http://tauri.localhost/index.html")), Nav::Stay);
        assert_eq!(route(&url("https://galaxysurvivor.es/galaxy")), Nav::Stay);
        assert_eq!(route(&url("about:blank")), Nav::Stay);
    }

    #[test]
    fn payments_leave_and_come_back_in_the_window() {
        assert_eq!(
            route(&url("https://hooks.stripe.com/3d_secure_2/hosted?x=1")),
            Nav::Stay
        );
        assert_eq!(route(&url("https://acs.unbanco.es/challenge")), Nav::Stay);
    }

    #[test]
    fn plain_http_and_mail_open_outside() {
        assert_eq!(route(&url("http://example.com/")), Nav::Outside);
        assert_eq!(route(&url("mailto:contacto@rayelus.com")), Nav::Outside);
    }

    #[test]
    fn script_and_file_addresses_go_nowhere() {
        assert_eq!(route(&url("javascript:alert(1)")), Nav::Block);
        assert_eq!(route(&url("file:///C:/Windows/system32")), Nav::Block);
        assert_eq!(route(&url("data:text/html,hola")), Nav::Block);
    }

    #[test]
    fn links_for_another_tab_open_in_the_players_browser() {
        assert_eq!(new_window(&url("https://discord.gg/2TA8RvKXv3")), Nav::Outside);
        assert_eq!(new_window(&url("https://galaxysurvivor.es/condiciones")), Nav::Outside);
        assert_eq!(new_window(&url("http://example.com/")), Nav::Outside);
        assert_eq!(new_window(&url("mailto:contacto@rayelus.com")), Nav::Outside);
    }

    #[test]
    fn new_windows_never_open_the_start_page_or_scripts() {
        assert_eq!(new_window(&url("http://tauri.localhost/index.html")), Nav::Block);
        assert_eq!(new_window(&url("javascript:alert(1)")), Nav::Block);
        assert_eq!(new_window(&url("about:blank")), Nav::Block);
    }
}
