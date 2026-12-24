//! Optional product hook. Register one instance with Builder::manage.
//! Callbacks operate on shared native document models across all windows.
pub struct RestartGuard {
    pub has_unsaved_work: Box<dyn Fn() -> bool + Send + Sync>,
    pub save_all: Box<dyn Fn() -> Result<(), String> + Send + Sync>,
}

impl RestartGuard {
    pub(crate) fn prepare(&self, confirm: impl FnOnce() -> bool) -> Result<bool, String> {
        if !(self.has_unsaved_work)() {
            return Ok(true);
        }
        if !confirm() {
            return Ok(false);
        }
        (self.save_all)()?;
        // Another window may have edited a document while the dialog was open.
        Ok(!(self.has_unsaved_work)())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::{
        atomic::{AtomicBool, Ordering},
        Arc,
    };

    #[test]
    fn cancel_and_failed_save_block_restart() {
        let guard = RestartGuard {
            has_unsaved_work: Box::new(|| true),
            save_all: Box::new(|| Err("offline".into())),
        };
        assert_eq!(guard.prepare(|| false), Ok(false));
        assert!(guard.prepare(|| true).is_err());
        let changed = RestartGuard {
            save_all: Box::new(|| Ok(())),
            ..guard
        };
        assert_eq!(changed.prepare(|| true), Ok(false));
    }
    #[test]
    fn saved_documents_allow_restart_without_a_second_prompt() {
        let dirty = Arc::new(AtomicBool::new(true));
        let state = dirty.clone();
        let guard = RestartGuard {
            has_unsaved_work: Box::new(move || state.load(Ordering::Relaxed)),
            save_all: Box::new(move || {
                dirty.store(false, Ordering::Relaxed);
                Ok(())
            }),
        };
        assert_eq!(guard.prepare(|| true), Ok(true));
        assert_eq!(guard.prepare(|| panic!("unexpected prompt")), Ok(true));
    }
}
