//! Closing the app during a run (plans «Galaxy Survivor para Windows» and «Pantalla de carga de la app de Windows»,
//! 2026-12-13): it asks first, and only once at a time, however many times the player presses the close button.

use std::sync::atomic::{AtomicBool, Ordering};

/// What a request to close the window does.
#[derive(Debug, PartialEq, Eq)]
pub enum Close {
    /// No run on: it closes.
    Now,
    /// A run is on and nobody is asking yet: ask the player.
    Ask,
    /// A run is on and the question is already on screen: nothing more.
    Wait,
}

/// Decides a close request; after `Ask`, `asking` stays set until the question is answered.
pub fn decide(guard: bool, asking: &AtomicBool) -> Close {
    if !guard {
        return Close::Now;
    }
    match asking.compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst) {
        Ok(_) => Close::Ask,
        Err(_) => Close::Wait,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn without_a_run_it_closes_at_once() {
        let asking = AtomicBool::new(false);
        assert_eq!(decide(false, &asking), Close::Now);
        assert!(!asking.load(Ordering::SeqCst));
    }

    #[test]
    fn during_a_run_it_asks_once_until_answered() {
        let asking = AtomicBool::new(false);
        assert_eq!(decide(true, &asking), Close::Ask);
        assert_eq!(decide(true, &asking), Close::Wait);
        assert_eq!(decide(true, &asking), Close::Wait);
        asking.store(false, Ordering::SeqCst);
        assert_eq!(decide(true, &asking), Close::Ask);
    }
}
