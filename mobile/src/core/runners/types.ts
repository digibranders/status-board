/** Times are unix seconds. A run here is one GitHub job, and a workflow run is the group of jobs GitHub shows as one run. */

export type CiStatus = "queued" | "in_progress" | "completed" | (string & {});

/** The three names that identify a job over all its runs. */
export interface JobRef {
    repo: string;
    workflowName: string;
    jobName: string;
}

export interface CiRun extends JobRef {
    id: number;
    serverId: number;
    serverName: string;
    branch: string | null;
    sha: string | null;
    htmlUrl: string | null;
    status: CiStatus;
    conclusion: string | null;
    /** GitHub never reported the end */
    stale: boolean;
    queuedAt: number | null;
    startedAt: number | null;
    completedAt: number | null;
    waitSeconds: number | null;
    durationSeconds: number | null;
    cpuSeconds: number | null;
    memPeak: number | null;
    memTotal: number | null;
    /** The last resource numbers are in */
    metricsFinal: boolean;
    usualSeconds: number | null;
    slow: boolean;
    heavy: boolean;
    waited: boolean;
}

export interface WorkflowInfo {
    runId: number | string | null;
    repo: string;
    workflowName: string;
    title: string | null;
    number: number | null;
    event: string | null;
    actor: string | null;
    prNumber: number | null;
    branch: string | null;
    sha: string | null;
    status: CiStatus;
    conclusion: string | null;
    stale: boolean;
    queuedAt: number | null;
    startedAt: number | null;
    completedAt: number | null;
}

export interface WorkflowRun extends WorkflowInfo {
    /** The job to open */
    id: number;
    jobCount: number;
    durationSeconds: number | null;
    memPeak: number | null;
    memTotal: number | null;
    heavy: boolean;
}

export interface CiSummary {
    running: number;
    queued: number;
    today: { runs: number; failed: number };
}

export type OverviewRange = "1h" | "6h" | "24h";

export interface CiOverview {
    running: (CiRun & { elapsedSeconds: number; cpuMillicores: number | null; memBytes: number | null; cpuCount: number | null }) | null;
    queue: (CiRun & { waitedSeconds: number | null; startsInSeconds: number | null })[];
    idleSince: number | null;
    range: { from: number; to: number };
    series: { ts: number; cpu: number | null; mem: number | null; memTotal: number | null }[];
    lanes: { label: string; runs: CiRun[] }[];
    load1: number | null;
    cpuCount: number | null;
}

export type AttentionItem =
    | (JobRef & {
          kind: "slower";
          value: number;
          detail: { usualSeconds: number; recentSeconds: number; step: string | null; stepRatio: number | null };
      })
    | (JobRef & { kind: "fails"; value: number; detail: { failed: number; total: number } })
    | { kind: "memory"; repo: string | null; value: number; detail: { count: number } }
    | { kind: "queue"; value: number; detail: { count: number; fromHour: number; toHour: number } };

export type ResultFilter = "success" | "failure" | "cancelled" | "running" | "queued";
export type RunFlag = "slow" | "heavy" | "waited";

export interface RunFilters {
    view: "runs" | "jobs";
    repo: string | null;
    result: ResultFilter | null;
    /** Only for jobs */
    flag: RunFlag | null;
}

export interface RunPage<T> {
    runs: T[];
    total: number;
    /** Every repo with a run, for the filter */
    repos: string[];
}

export interface RepoRow {
    repo: string;
    seconds: number;
    /** Percent of the time of all repos */
    share: number | null;
    runs: number;
    usualSeconds: number | null;
    failedShare: number | null;
    memPeak: number | null;
    /** How many of the runs used most of the memory */
    heavy: number;
}

export interface ReposReport {
    totalSeconds: number;
    totalRuns: number;
    repos: RepoRow[];
}

export interface JobRow extends JobRef {
    runs: number;
    usualSeconds: number | null;
    worstSeconds: number | null;
    failedShare: number | null;
    memPeak: number | null;
    /** How many of the runs used most of the memory */
    heavy: number;
    /** Durations of the last runs, oldest first */
    trend: (number | null)[];
}

export interface RepoReport {
    runs: number;
    seconds: number;
    share: number | null;
    failedShare: number | null;
    usualSeconds: number | null;
    /** Start of the day, runs, failed runs */
    days: [number, number, number][];
    jobs: JobRow[];
    recent: CiRun[];
}

export interface TrendPoint {
    id: number;
    startedAt: number;
    durationSeconds: number | null;
    conclusion: string | null;
    slow: boolean;
}

export interface WorkflowReport {
    from: number;
    to: number;
    usualSeconds: number | null;
    worstSeconds: number | null;
    runs: number;
    failed: number;
    failedShare: number | null;
    slower: { value: number; detail: { usualSeconds: number; recentSeconds: number; step: string | null; stepRatio: number | null } } | null;
    points: TrendPoint[];
    steps: { name: string; usualSeconds: number | null; earlierSeconds: number | null; growth: number | null }[];
    recent: CiRun[];
}

export interface CapacityReport {
    machines: number;
    busySeconds: number;
    windowSeconds: number;
    waitedCount: number;
    totalRuns: number;
    longestWaitSeconds: number | null;
    /** Start of the hour, busy seconds, jobs that waited */
    hours: [number, number, number][];
}

export interface StoredStep {
    name: string;
    number: number;
    conclusion: string | null;
    startedAt: number | null;
    completedAt: number | null;
    seconds: number | null;
    usualSeconds: number | null;
    slow: boolean;
}

export interface LiveStep {
    number: number;
    name: string;
    status: CiStatus;
    conclusion: string | null;
    startedAt: number | null;
    completedAt: number | null;
}

/** A step as the run page shows it. */
export interface RunStep extends LiveStep {
    seconds: number | null;
    usualSeconds: number | null;
    slow: boolean;
}

export interface RunJob {
    /** Null for a job that ran on another runner, which has no page */
    id: number | null;
    jobName: string;
    status: CiStatus;
    conclusion: string | null;
    stale?: boolean;
    startedAt: number | null;
    completedAt: number | null;
}

export interface PastRun {
    id: number;
    startedAt: number | null;
    durationSeconds: number | null;
    conclusion: string | null;
}

export interface RunDetail {
    run: CiRun & {
        cpuCount: number | null;
        /** Time, CPU in millicores, memory in bytes */
        samples: [number, number | null, number | null][];
        steps: StoredStep[];
        history: PastRun[];
    };
    workflow: WorkflowInfo;
    jobs: RunJob[];
}

export interface LiveRun {
    /** False when the machine has no GitHub token */
    connected: boolean;
    jobs: RunJob[];
    steps: LiveStep[];
}

export interface LogLine {
    n: number;
    text: string;
    kind?: string;
}

export interface LogStep {
    number: number;
    /** Lines the step wrote. The server sends the last 2000. */
    total: number;
    lines: LogLine[];
}

export interface RunnerSetup {
    runnerName: string;
    labels: string[];
    detectedName: string | null;
    verified: boolean;
    webhookSecret: string | null;
    hasToken: boolean;
}
