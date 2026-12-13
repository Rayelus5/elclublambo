//! The window always fits its screen (plan «Pantalla de carga de la app de Windows», 2026-12-13): a laptop at 125 or
//! 150 % scale has less room than its pixels say, and a window saved on a bigger screen can come back too big.

/// The part of a window the player sees, from its outer and inner sizes (physical pixels). Windows 10 and 11 keep an
/// invisible resize border on the left, the right and the bottom, as wide on each side, and the outer size counts it:
/// a window snapped to half the screen is a few pixels «bigger» than the screen.
pub fn visible(outer: (u32, u32), inner: (u32, u32)) -> (u32, u32) {
    let border = outer.0.saturating_sub(inner.0) / 2;
    (inner.0, outer.1.saturating_sub(border))
}

/// The size a window of `size` takes to fit a work area of `area`, both in physical pixels: none if it fits; else each
/// side over 90 % of the area's shrinks to that.
pub fn fit(size: (u32, u32), area: (u32, u32)) -> Option<(u32, u32)> {
    let (width, height) = size;
    let (room_w, room_h) = area;
    if width <= room_w && height <= room_h {
        return None;
    }
    let share = |room: u32| (f64::from(room) * 0.9).floor() as u32;
    Some((width.min(share(room_w)), height.min(share(room_h))))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_window_that_fits_stays() {
        assert_eq!(fit((1600, 900), (1920, 1040)), None);
        assert_eq!(fit((1920, 1040), (1920, 1040)), None);
    }

    #[test]
    fn a_window_too_big_for_a_laptop_at_125_shrinks() {
        assert_eq!(fit((1600, 900), (1536, 824)), Some((1382, 741)));
    }

    #[test]
    fn what_counts_is_what_the_player_sees() {
        // 100 %: 7 px invisible borders, a 31 px title bar, a 1920×1040 work area.
        let area = (1920, 1040);
        let half = visible((960, 1040), (946, 1002));
        assert_eq!(half, (946, 1033));
        assert_eq!(fit(half, area), None);
        let tall = visible((1280, 1047), (1266, 1009));
        assert_eq!(tall, (1266, 1040));
        assert_eq!(fit(tall, area), None);
        // 150 %: a 1280×720 page is 1920×1080, which does not fit a 1920×1032 work area.
        let laptop = visible((1942, 1137), (1920, 1080));
        assert_eq!(laptop, (1920, 1126));
        assert_eq!(fit(laptop, (1920, 1032)), Some((1728, 928)));
    }

    #[test]
    fn only_the_side_that_does_not_fit_shrinks() {
        assert_eq!(fit((1000, 900), (1536, 824)), Some((1000, 741)));
    }
}
