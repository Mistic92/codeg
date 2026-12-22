//! Conversations a device has open outside the shared tab set.
//!
//! The phone UI (`/mobile`) keeps its tabs to itself: a conversation opened
//! there must not appear in every client's tab strip, so it is never written
//! to `opened_tab`. The idle sweep still has to know it is open, or its agent
//! ends once the phone locks and the page stops touching the connection. The
//! phone UI therefore reports the list here, and the sweep counts it with the
//! shared tabs (see `acp::idle_sweep`).
//!
//! In memory only: the agents it protects do not outlive the process either.

use std::collections::{HashMap, HashSet};
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// How long a report counts after the device was last heard from. A page that
/// is gone for good cannot take its report back, and a locked phone looks the
/// same, so this is a bound rather than a timeout to tune.
pub const DEVICE_TABS_TTL: Duration = Duration::from_secs(12 * 60 * 60);

struct Report {
    conversations: HashSet<i32>,
    at: Instant,
}

/// The latest report of each client (one browser tab of the phone UI).
#[derive(Default)]
pub struct DeviceTabs {
    reports: Mutex<HashMap<String, Report>>,
}

impl DeviceTabs {
    /// Replace what `client` has open. An empty list forgets the client.
    pub fn report(&self, client: String, conversations: Vec<i32>, now: Instant) {
        let mut reports = self.reports.lock().unwrap_or_else(|p| p.into_inner());
        reports.retain(|_, report| is_fresh(report, now));
        if conversations.is_empty() {
            reports.remove(&client);
            return;
        }
        reports.insert(
            client,
            Report {
                conversations: conversations.into_iter().collect(),
                at: now,
            },
        );
    }

    /// Every conversation some device has open.
    pub fn open(&self, now: Instant) -> HashSet<i32> {
        let reports = self.reports.lock().unwrap_or_else(|p| p.into_inner());
        reports
            .values()
            .filter(|report| is_fresh(report, now))
            .flat_map(|report| report.conversations.iter().copied())
            .collect()
    }
}

fn is_fresh(report: &Report, now: Instant) -> bool {
    now.saturating_duration_since(report.at) < DEVICE_TABS_TTL
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_report_replaces_the_clients_previous_one() {
        let tabs = DeviceTabs::default();
        let now = Instant::now();
        tabs.report("phone".into(), vec![1, 2], now);
        tabs.report("tablet".into(), vec![3], now);
        assert_eq!(tabs.open(now), HashSet::from([1, 2, 3]));

        tabs.report("phone".into(), vec![2], now);
        assert_eq!(tabs.open(now), HashSet::from([2, 3]));

        tabs.report("phone".into(), vec![], now);
        assert_eq!(tabs.open(now), HashSet::from([3]));
    }

    #[test]
    fn a_report_expires_when_the_device_stays_away() {
        let tabs = DeviceTabs::default();
        let now = Instant::now();
        tabs.report("phone".into(), vec![1], now);
        let almost = now + DEVICE_TABS_TTL - Duration::from_secs(1);
        assert_eq!(tabs.open(almost), HashSet::from([1]));
        assert!(tabs.open(now + DEVICE_TABS_TTL).is_empty());

        tabs.report("phone".into(), vec![1], almost);
        assert_eq!(tabs.open(now + DEVICE_TABS_TTL), HashSet::from([1]));
    }
}
