export type MaintenanceStrategy =
    | "manual"
    | "single"
    | "recurring-interval"
    | "recurring-weekday"
    | "recurring-day-of-month"
    | "cron";

export type MaintenanceStatus = "under-maintenance" | "scheduled" | "inactive" | "ended" | "unknown";

export interface MaintenanceTime {
    hours: number;
    minutes: number;
}

export interface MaintenanceTimeslot {
    startDate: string;
    endDate: string;
}

export interface MaintenanceSummary {
    id: number;
    title: string;
    description: string;
    strategy: MaintenanceStrategy;
    intervalDay?: number;
    active: boolean;
    dateRange: (string | null)[];
    timeRange: MaintenanceTime[];
    weekdays: number[];
    daysOfMonth: number[];
    timeslotList: MaintenanceTimeslot[];
    cron: string | null;
    duration: number;
    durationMinutes: number;
    timezone: string;
    timezoneOption: string;
    timezoneOffset: string;
    status: MaintenanceStatus;
}

export interface SaveMaintenanceInput {
    id?: number;
    title: string;
    description: string;
    strategy: MaintenanceStrategy;
    active: boolean;
    /** `YYYY-MM-DD HH:mm` in the zone of `timezoneOption` */
    startDate?: string;
    endDate?: string;
    cron?: string;
    durationMinutes?: number;
    timezoneOption?: string;
}
