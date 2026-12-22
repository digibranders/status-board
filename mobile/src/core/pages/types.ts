export interface PublicBeat {
    status: number;
    time: string;
    msg?: string | null;
    ping?: number | null;
}
export interface PublicMonitor {
    id: number;
    name: string;
    type?: string;
    sendUrl?: boolean;
    url?: string;
}
export interface PublicGroup {
    id?: number;
    name: string;
    weight?: number;
    monitorList: PublicMonitor[];
}
export type UpdateState = "investigating" | "identified" | "monitoring" | "resolved";
/** One entry in the thread below an update */
export interface FollowUp {
    id: number;
    state: UpdateState;
    body: string;
    createdDate: string;
}
export interface PageUpdate {
    id: number;
    /** Missing on servers without follow-ups, empty when none was chosen */
    state?: UpdateState | "";
    updates?: FollowUp[];
    style: string;
    title: string;
    content: string;
    pin: boolean;
    active: boolean;
    createdDate: string | null;
    lastUpdatedDate: string | null;
}
export interface PublicPageConfig {
    slug: string;
    title: string;
    description?: string | null;
    icon?: string | null;
    theme: string;
    published?: boolean;
}
export interface PublicPage {
    config: PublicPageConfig;
    incidents: PageUpdate[];
    publicGroupList: PublicGroup[];
}
export interface PublicHeartbeats {
    heartbeatList: Record<string, PublicBeat[]>;
    uptimeList: Record<string, number>;
}
/** The full config the server's saveStatusPage needs, kept opaque so unknown fields round-trip */
export type PageConfig = { slug: string; title: string; theme: string; icon?: string | null; [key: string]: unknown };
/** A group as `saveStatusPage` takes it */
export interface SaveGroup {
    id?: number;
    name: string;
    monitorList: { id: number; sendUrl?: boolean; url?: string }[];
}
export type PageTheme = "auto" | "light" | "dark";
export type UpdateStyle = "info" | "warning" | "danger";
