const { StatusboardServer } = require("./statusboard-server");
const { clearOldData } = require("./jobs/clear-old-data");
const { incrementalVacuum } = require("./jobs/incremental-vacuum");
const { rollupServerMetrics } = require("./jobs/rollup-server-metrics");
const { measureRegions } = require("./jobs/measure-regions");
const { sendBrandReports } = require("./jobs/send-brand-reports");
const { checkSoftwareSupport } = require("./jobs/check-software-support");
const Cron = require("croner");

const jobs = [
    {
        name: "clear-old-data",
        interval: "14 03 * * *",
        jobFunc: clearOldData,
        croner: null,
    },
    {
        name: "incremental-vacuum",
        interval: "*/5 * * * *",
        jobFunc: incrementalVacuum,
        croner: null,
    },
    {
        name: "rollup-server-metrics",
        interval: "*/5 * * * *",
        jobFunc: rollupServerMetrics,
        croner: null,
    },
    {
        name: "measure-regions",
        interval: "22 * * * *",
        jobFunc: measureRegions,
        croner: null,
    },
    {
        name: "send-brand-reports",
        interval: "7 * * * *",
        jobFunc: sendBrandReports,
        croner: null,
    },
    {
        name: "check-software-support",
        interval: "41 * * * *",
        jobFunc: checkSoftwareSupport,
        croner: null,
    },
];

/**
 * Initialize background jobs
 * @returns {Promise<void>}
 */
const initBackgroundJobs = async function () {
    const timezone = await StatusboardServer.getInstance().getTimezone();

    for (const job of jobs) {
        const cornerJob = new Cron(
            job.interval,
            {
                name: job.name,
                timezone,
            },
            job.jobFunc
        );
        job.croner = cornerJob;
    }
};

/**
 * Stop all background jobs if running
 * @returns {void}
 */
const stopBackgroundJobs = function () {
    for (const job of jobs) {
        if (job.croner) {
            job.croner.stop();
            job.croner = null;
        }
    }
};

module.exports = {
    initBackgroundJobs,
    stopBackgroundJobs,
};
