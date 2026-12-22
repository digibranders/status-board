import type { Requester } from "./api/socketClient";

export type Vital = "lcp" | "inp" | "cls";
export type VitalRating = "good" | "fair" | "poor";

export interface VitalSummary {
    samples: number;
    /** Three in four visits stayed under this: milliseconds for LCP and INP, a score for CLS */
    p75: number;
    rating: VitalRating;
}
/** A metric without visits is left out */
export type VitalSet = Partial<Record<Vital, VitalSummary>>;

export interface Vitals {
    total: VitalSet;
    /** `ts` is the start of the UTC day in seconds */
    daily: (VitalSet & { ts: number })[];
    /** Most visits first */
    pages: (VitalSet & { path: string; visits: number })[];
}

export const VITALS: { key: Vital; label: string; help: string }[] = [
    { key: "lcp", label: "Largest content shown (LCP)", help: "Good is under 2.5 s" },
    { key: "inp", label: "Reaction to clicks (INP)", help: "Good is under 200 ms" },
    { key: "cls", label: "Layout movement (CLS)", help: "Good is under 0.1" },
];

/** The ranges the server accepts, in days */
export const VITAL_RANGES = [1, 7, 30, 90].map((days) => ({ value: days, label: days === 1 ? "24 h" : `${days} days` }));

export function vitalText(vital: Vital, summary: VitalSummary | undefined): string {
    if (!summary) {
        return "No data";
    }
    if (vital === "cls") {
        return summary.p75.toFixed(2);
    }
    return vital === "lcp" ? `${(summary.p75 / 1000).toFixed(1)} s` : `${Math.round(summary.p75)} ms`;
}

export async function getVitals(request: Requester, projectId: number, days: number): Promise<Vitals> {
    const { total, daily, pages } = await request("getWebVitals", projectId, days);
    return { total, daily, pages } as Vitals;
}
