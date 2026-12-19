/*
 * Pure formatting and color helpers shared by the Servers UI pages and charts.
 */

const BYTE_UNITS = [ "B", "KB", "MB", "GB", "TB", "PB" ];
const SERIES_COUNT = 8;

/**
 * Format a byte count into a short binary unit string (for example "1.5 GB").
 * @param {number} bytes Byte count
 * @returns {string} Formatted byte string
 */
export function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes <= 0) {
        return "0 B";
    }
    let value = bytes;
    let unitIndex = 0;
    while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
        value /= 1024;
        unitIndex++;
    }
    if (unitIndex === 0) {
        return `${Math.round(value)} B`;
    }
    return `${value.toFixed(1)} ${BYTE_UNITS[unitIndex]}`;
}

/**
 * Format a byte-per-second rate into a short readable string (for example "1.2 MB/s").
 * @param {number} bps Bytes per second
 * @returns {string} Formatted rate string
 */
export function formatRate(bps) {
    return `${formatBytes(bps)}/s`;
}

/**
 * Format a percentage with one decimal below 10 and whole numbers from 10 up.
 * @param {number} value Percentage value (0 to 100)
 * @returns {string} Formatted percentage string
 */
export function formatPercent(value) {
    if (!Number.isFinite(value) || value < 0) {
        return "0.0%";
    }
    if (value < 10) {
        return `${value.toFixed(1)}%`;
    }
    return `${Math.round(value)}%`;
}

/**
 * Format a duration in seconds into at most two compact units (for example "1d 2h").
 * @param {number} seconds Duration in seconds
 * @returns {string} Formatted duration string
 */
export function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds <= 0) {
        return "0s";
    }
    const total = Math.floor(seconds);
    const days = Math.floor(total / 86400);
    const hours = Math.floor((total % 86400) / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;

    if (days > 0) {
        return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
    }
    if (hours > 0) {
        return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
    }
    if (minutes > 0) {
        return `${minutes}m`;
    }
    return `${secs}s`;
}

/**
 * Convert CPU millicores into a percentage of total host CPUs.
 * @param {number} millicores CPU usage in millicores
 * @param {number} cpuCount Number of host CPUs
 * @returns {number} CPU percentage (0 or greater)
 */
export function cpuPercent(millicores, cpuCount) {
    if (!Number.isFinite(millicores) || !Number.isFinite(cpuCount) || cpuCount <= 0) {
        return 0;
    }
    return Math.max(0, millicores / (cpuCount * 10));
}

/**
 * Return the CSS variable for a categorical chart series color.
 * Index wraps across 8 series colors; -1 returns the muted color used for "Other".
 * @param {number} index Zero-based series index, or -1 for Other
 * @returns {string} CSS variable expression
 */
export function seriesColor(index) {
    if (index === -1) {
        return "var(--text-tertiary)";
    }
    const slot = ((Math.trunc(index) % SERIES_COUNT) + SERIES_COUNT) % SERIES_COUNT;
    return `var(--series-${slot + 1})`;
}
