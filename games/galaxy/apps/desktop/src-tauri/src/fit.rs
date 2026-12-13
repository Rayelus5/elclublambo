//! The window always fits its screen (plan «Pantalla de carga de la app de Windows», 2026-12-13): a laptop at 125 or
//! 150 % scale has less room than its pixels say, and a window saved on a bigger screen can come back too big.

/// The size a window of `size` takes to fit a work area of `area`, both in physical pixels: none if it fits, else each
/// side that does not fit shrinks to 90 % of the area's.
pub fn fit(_size: (u32, u32), _area: (u32, u32)) -> Option<(u32, u32)> {
    unimplemented!()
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
    fn only_the_side_that_does_not_fit_shrinks() {
        assert_eq!(fit((1000, 900), (1536, 824)), Some((1000, 741)));
    }
}
