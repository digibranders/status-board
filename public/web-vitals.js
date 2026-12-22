/*
 * Measures how fast pages are for real visitors and sends it to Statusboard when they leave:
 * <script src="https://<statusboard>/web-vitals.js" data-project="<id>" data-key="<public key>" defer></script>
 * It sets no cookie and sends no address, only the path and three numbers.
 */
(function () {
    const script = document.currentScript;
    const { project, key } = (script && script.dataset) || {};
    if (!project || !key || navigator.webdriver || !window.PerformanceObserver || !navigator.sendBeacon) {
        return;
    }
    const target = `${new URL(script.src).origin}/api/${project}/vitals?key=${encodeURIComponent(key)}`;
    // shortcut: an app that changes pages without loading counts as its first page; measure soft navigations when needed
    const path = location.pathname;
    let lcp = null;
    let cls = 0;
    let shift = { value: 0, start: 0, end: 0 };
    let sent = document.visibilityState === "hidden";
    const interactions = new Map();

    const observe = (type, read, options) => {
        try {
            const observer = new PerformanceObserver((list) => list.getEntries().forEach(read));
            observer.observe({ type, buffered: true, ...options });
            return () => observer.takeRecords().forEach(read);
        } catch (e) {
            // This browser cannot measure it
            return () => {};
        }
    };
    const flush = [
        observe("largest-contentful-paint", (entry) => {
            lcp = entry.startTime;
        }),
        observe("layout-shift", (entry) => {
            if (entry.hadRecentInput) {
                return;
            }
            // Shifts within a second of each other, for at most five seconds, count together
            if (entry.startTime - shift.end > 1000 || entry.startTime - shift.start > 5000) {
                shift = { value: 0, start: entry.startTime, end: entry.startTime };
            }
            shift.value += entry.value;
            shift.end = entry.startTime;
            cls = Math.max(cls, shift.value);
        }),
        observe(
            "event",
            (entry) => {
                if (entry.interactionId) {
                    interactions.set(
                        entry.interactionId,
                        Math.max(interactions.get(entry.interactionId) || 0, entry.duration)
                    );
                }
            },
            { durationThreshold: 40 }
        ),
    ];
    const hasShifts = (PerformanceObserver.supportedEntryTypes || []).includes("layout-shift");

    const send = () => {
        if (sent) {
            return;
        }
        sent = true;
        flush.forEach((read) => read());
        // One slow outlier is forgiven for every 50 interactions
        const slowest = [...interactions.values()].sort((a, b) => b - a);
        const inp = slowest[Math.min(slowest.length - 1, Math.floor(slowest.length / 50))];
        const visit = { path, lcp, inp: inp === undefined ? null : inp, cls: hasShifts ? cls : null };
        navigator.sendBeacon(target, JSON.stringify(visit));
    };
    document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && send());
    window.addEventListener("pagehide", send);
})();
