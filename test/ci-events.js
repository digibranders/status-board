/**
 * Build a GitHub workflow_job webhook payload for tests.
 * @param {string} action Event action: queued, in_progress or completed
 * @param {object} job Fields that override the default workflow_job
 * @param {string} repo Repository full name
 * @returns {object} Webhook payload
 */
function jobEvent(action, job = {}, repo = "digibranders/brandbasket-platform") {
    return {
        action,
        repository: { full_name: repo },
        workflow_job: {
            id: 4821,
            run_id: 77,
            run_attempt: 1,
            workflow_name: "CI",
            name: "Lint, typecheck, test, build",
            head_branch: "fix/cart-totals",
            head_sha: "a".repeat(40),
            html_url: "https://github.com/digibranders/brandbasket-platform/actions/runs/77/job/4821",
            status: action,
            conclusion: null,
            labels: ["self-hosted", "Linux", "X64"],
            runner_name: null,
            created_at: "2026-12-22T08:29:00Z",
            started_at: "2026-12-22T08:29:00Z",
            completed_at: null,
            steps: [],
            ...job,
        },
    };
}

module.exports = { jobEvent };
