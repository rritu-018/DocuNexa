use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

/// Small bounded in-memory fixed-window limiter. Suitable for a single API
/// instance. In a multi-instance deployment this should be replaced with a
/// shared limiter (e.g. Redis) — the interface is intentionally small.
///
/// Note: For deployments behind a load balancer with multiple instances,
/// replace this with a Redis-backed shared rate limiter to prevent
/// rate bypass across instances.
pub struct RateLimiter {
    entries: Mutex<HashMap<String, Window>>,
    max_entries: usize,
}

struct Window {
    started: Instant,
    length: Duration,
    count: u32,
}

pub struct Decision {
    pub allowed: bool,
    pub retry_after_seconds: u64,
}

impl RateLimiter {
    pub fn new(max_entries: usize) -> Self {
        Self {
            entries: Mutex::new(HashMap::new()),
            max_entries,
        }
    }

    pub fn check(&self, key: &str, limit: u32, window: Duration) -> Decision {
        let now = Instant::now();
        let mut entries = self.entries.lock().unwrap_or_else(|e| e.into_inner());
        if entries.len() >= self.max_entries {
            // Each entry lives as long as its own window. Judging all of them
            // by the caller's would forget failed sign-ins too early.
            entries.retain(|_, w| now.duration_since(w.started) < w.length);
            if entries.len() >= self.max_entries {
                // Fail closed for new keys under memory pressure rather than
                // growing without bound.
                return Decision {
                    allowed: false,
                    retry_after_seconds: 60,
                };
            }
        }
        let entry = entries.entry(key.to_string()).or_insert_with(|| Window {
            started: now,
            length: window,
            count: 0,
        });
        if now.duration_since(entry.started) >= window {
            entry.started = now;
            entry.count = 0;
        }
        entry.count += 1;
        let elapsed = now.duration_since(entry.started);
        Decision {
            allowed: entry.count <= limit,
            retry_after_seconds: window.saturating_sub(elapsed).as_secs().max(1),
        }
    }

    /// Forgets what was counted, for example after a correct password.
    pub fn clear(&self, key: &str) {
        self.entries
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(key);
    }
}

impl Default for RateLimiter {
    fn default() -> Self {
        Self::new(20_000)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_after_limit() {
        let limiter = RateLimiter::new(100);
        for _ in 0..3 {
            assert!(limiter.check("k", 3, Duration::from_secs(60)).allowed);
        }
        assert!(!limiter.check("k", 3, Duration::from_secs(60)).allowed);
        assert!(limiter.check("other", 3, Duration::from_secs(60)).allowed);
    }

    #[test]
    fn a_cleared_key_starts_again() {
        let limiter = RateLimiter::new(100);
        let minute = Duration::from_secs(60);
        assert!(limiter.check("k", 1, minute).allowed);
        assert!(!limiter.check("k", 1, minute).allowed);
        limiter.clear("k");
        assert!(limiter.check("k", 1, minute).allowed);
    }

    #[test]
    fn a_short_window_does_not_clear_a_longer_one() {
        let limiter = RateLimiter::new(2);
        let hour = Duration::from_secs(3600);
        assert!(limiter.check("login", 1, hour).allowed);
        assert!(limiter.check("a", 1, Duration::ZERO).allowed);
        assert!(limiter.check("b", 1, Duration::ZERO).allowed);
        assert!(!limiter.check("login", 1, hour).allowed);
    }
}
