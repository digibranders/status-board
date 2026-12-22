const LABEL_GAP = 8;

/** Chart.js plugin: a dashed line for every deploy, reboot and upgrade. Set the items in options.plugins.markers. */
export const markersPlugin = {
    id: "markers",
    afterDatasetsDraw(chart, args, options) {
        const { ctx, chartArea, scales } = chart;
        let free = chartArea.left;
        for (const { ts, label } of options.items ?? []) {
            const x = scales.x.getPixelForValue(ts * 1000);
            if (x < chartArea.left || x > chartArea.right) {
                continue;
            }
            ctx.save();
            ctx.strokeStyle = options.color;
            ctx.fillStyle = options.color;
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.beginPath();
            ctx.moveTo(x, chartArea.top);
            ctx.lineTo(x, chartArea.bottom);
            ctx.stroke();
            ctx.font = `11px ${options.font}`;
            const width = ctx.measureText(label).width;
            // The list under the charts names the ones that have no room here
            const left = Math.min(x + 4, chartArea.right - width);
            if (left >= free) {
                ctx.textBaseline = "top";
                ctx.fillText(label, left, chartArea.top + 2);
                free = left + width + LABEL_GAP;
            }
            ctx.restore();
        }
    },
};

/**
 * @param {{ts: number, kind: string}[]} markers Markers from the server
 * @param {(key: string) => string} t Translate
 * @returns {object} Options for the plugin
 */
export function markerOptions(markers, t) {
    const styles = getComputedStyle(document.body);
    return {
        items: markers.map(({ ts, kind }) => ({ ts, label: t(`marker-${kind}`) })),
        color: styles.getPropertyValue("--text-secondary").trim(),
        font: styles.getPropertyValue("--font-sans").trim() || "sans-serif",
    };
}

const RANGE_HOURS = { "1h": 1, "6h": 6, "24h": 24, "7d": 168, "30d": 720, "1y": 8760 };

/**
 * Load what changed in the shown range into `page.markers`. The charts work without it, so a failure stays quiet.
 * @param {object} page Component with `range` and `markers`
 * @param {{serverId: ?number, monitorId: ?number}} what Server or monitor
 * @param {number} hours Length of the range
 * @returns {void}
 */
export function loadMarkers(page, what, hours = RANGE_HOURS[page.range]) {
    // Drop answers that arrive after the selection changed
    const request = (page.markersRequest = (page.markersRequest || 0) + 1);
    page.$root.getSocket().emit("getMarkers", what, Math.floor(Date.now() / 1000) - hours * 3600, (res) => {
        if (request === page.markersRequest) {
            page.markers = res.ok ? res.markers : [];
        }
    });
}
