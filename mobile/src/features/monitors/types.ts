import { Globe, HardDrives, Heartbeat, MagnifyingGlass, Plugs, type Icon } from "phosphor-react-native";
import type { MonitorType } from "@/core/monitors/factory";

/** The monitor types the app can create and edit, in plain language. */
export const MONITOR_TYPES: { type: MonitorType; title: string; help: string; icon: Icon }[] = [
    { type: "http", title: "Website", help: "Checks that a page responds with a good status", icon: Globe },
    { type: "keyword", title: "Keyword on a page", help: "Alerts when some text appears or goes missing", icon: MagnifyingGlass },
    { type: "ping", title: "Server ping", help: "Checks that a host answers", icon: HardDrives },
    { type: "port", title: "Port", help: "Checks that a TCP port accepts connections", icon: Plugs },
    { type: "push", title: "Heartbeat", help: "Alerts when a cron job stops checking in", icon: Heartbeat },
];
