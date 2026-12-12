// SPDX-License-Identifier: Apache-2.0
use std::collections::VecDeque;

const MAX_PENDING: usize = 256;
const MAX_URL_BYTES: usize = 32 * 1024;
pub(super) type Sink = Box<dyn Fn(Vec<String>) -> Result<(), String>>;

/// One application, on its main thread. Keep early URLs until JavaScript subscribes.
#[derive(Default)]
pub(super) struct OpenUrls {
    pending: VecDeque<String>,
    sink: Option<Sink>,
}

impl OpenUrls {
    pub(super) fn record(&mut self, urls: Vec<String>) -> Result<(), String> {
        for url in urls {
            if !url.is_empty() && url.len() <= MAX_URL_BYTES && self.pending.len() < MAX_PENDING {
                self.pending.push_back(url);
            }
        }
        self.flush()
    }

    pub(super) fn subscribe(&mut self, sink: Option<Sink>) -> Result<(), String> {
        self.sink = sink;
        self.flush()
    }

    fn flush(&mut self) -> Result<(), String> {
        if let Some(sink) = &self.sink {
            if !self.pending.is_empty() {
                sink(self.pending.iter().cloned().collect())?;
                self.pending.clear();
            }
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::{cell::RefCell, rc::Rc};

    #[test]
    fn buffers_early_urls_in_order_and_detaches() {
        let mut events = OpenUrls::default();
        events.record(vec!["notes://one".into()]).unwrap();
        events.record(vec!["file:///two".into()]).unwrap();
        let seen = Rc::new(RefCell::new(Vec::new()));
        let record = seen.clone();
        events
            .subscribe(Some(Box::new(move |urls| {
                record.borrow_mut().extend(urls);
                Ok(())
            })))
            .unwrap();
        events.record(vec!["notes://three".into()]).unwrap();
        events.subscribe(None).unwrap();
        events.record(vec!["notes://four".into()]).unwrap();
        assert_eq!(
            *seen.borrow(),
            ["notes://one", "file:///two", "notes://three"]
        );
        assert_eq!(events.pending, ["notes://four"]);
    }

    #[test]
    fn bounds_pending_urls_and_preserves_them_on_delivery_failure() {
        let mut events = OpenUrls::default();
        events
            .record(vec![String::new(), "x".repeat(MAX_URL_BYTES + 1)])
            .unwrap();
        events
            .record(
                (0..MAX_PENDING + 10)
                    .map(|n| format!("notes://{n}"))
                    .collect(),
            )
            .unwrap();
        assert_eq!(events.pending.len(), MAX_PENDING);
        assert!(events
            .subscribe(Some(Box::new(|_| Err("closed".into()))))
            .is_err());
        assert_eq!(events.pending.len(), MAX_PENDING);
        let seen = Rc::new(RefCell::new(Vec::new()));
        let record = seen.clone();
        events
            .subscribe(Some(Box::new(move |urls| {
                record.borrow_mut().extend(urls);
                Ok(())
            })))
            .unwrap();
        assert!(events.pending.is_empty());
        assert_eq!(seen.borrow().first().unwrap(), "notes://0");
        assert_eq!(seen.borrow().last().unwrap(), "notes://255");
    }
}
