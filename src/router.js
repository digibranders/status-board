import { createRouter, createWebHistory } from "vue-router";

import EmptyLayout from "./layouts/EmptyLayout.vue";
import Layout from "./layouts/Layout.vue";
import Dashboard from "./pages/Dashboard.vue";
import DashboardHome from "./pages/DashboardHome.vue";
import Details from "./pages/Details.vue";
import EditMonitor from "./pages/EditMonitor.vue";
import EditMaintenance from "./pages/EditMaintenance.vue";
import List from "./pages/List.vue";
import Incidents from "./pages/Incidents.vue";
const AddWebsites = () => import("./pages/AddWebsites.vue");
const Reports = () => import("./pages/Reports.vue");
const BrandReport = () => import("./pages/BrandReport.vue");
const Incident = () => import("./pages/Incident.vue");
const Errors = () => import("./pages/Errors.vue");
const ErrorIssue = () => import("./pages/ErrorIssue.vue");
const ErrorReleases = () => import("./pages/ErrorReleases.vue");
const WebVitals = () => import("./pages/WebVitals.vue");
const ErrorProjects = () => import("./pages/ErrorProjects.vue");
const ErrorProjectNew = () => import("./pages/ErrorProjectNew.vue");
const ErrorProjectSetup = () => import("./pages/ErrorProjectSetup.vue");
const ErrorProjectSettings = () => import("./pages/ErrorProjectSettings.vue");
const Servers = () => import("./pages/Servers.vue");
const Runners = () => import("./pages/Runners.vue");
const RunnerMachines = () => import("./pages/RunnerMachines.vue");
const RunnerRepos = () => import("./pages/RunnerRepos.vue");
const RunnerWorkflows = () => import("./pages/RunnerWorkflows.vue");
const RunnerRepo = () => import("./pages/RunnerRepo.vue");
const RunnerWorkflow = () => import("./pages/RunnerWorkflow.vue");
const RunnerCapacity = () => import("./pages/RunnerCapacity.vue");
const RunnerRuns = () => import("./pages/RunnerRuns.vue");
const RunnerRun = () => import("./pages/RunnerRun.vue");
const ServerNew = () => import("./pages/ServerNew.vue");
const ServerDetail = () => import("./pages/ServerDetail.vue");
const ServerProject = () => import("./pages/ServerProject.vue");
const AllProjects = () => import("./pages/AllProjects.vue");
const BrandDetail = () => import("./pages/BrandDetail.vue");
const Settings = () => import("./pages/Settings.vue");
import Setup from "./pages/Setup.vue";
import StatusPage from "./pages/StatusPage.vue";
import Entry from "./pages/Entry.vue";
import ManageStatusPage from "./pages/ManageStatusPage.vue";
import AddStatusPage from "./pages/AddStatusPage.vue";
import NotFound from "./pages/NotFound.vue";
import ResetPassword from "./pages/ResetPassword.vue";
import GetApp from "./pages/GetApp.vue";
import DockerHosts from "./components/settings/Docker.vue";
import ManageMaintenance from "./pages/ManageMaintenance.vue";
import APIKeys from "./components/settings/APIKeys.vue";
import SetupDatabase from "./pages/SetupDatabase.vue";

// Settings - Sub Pages
import Appearance from "./components/settings/Appearance.vue";
import General from "./components/settings/General.vue";
const Notifications = () => import("./components/settings/Notifications.vue");
import ReverseProxy from "./components/settings/ReverseProxy.vue";
import Tags from "./components/settings/Tags.vue";
import MonitorHistory from "./components/settings/MonitorHistory.vue";
const Security = () => import("./components/settings/Security.vue");
import Proxies from "./components/settings/Proxies.vue";
import About from "./components/settings/About.vue";
import RemoteBrowsers from "./components/settings/RemoteBrowsers.vue";
import MobileApp from "./components/settings/MobileApp.vue";
const Team = () => import("./components/settings/Team.vue");
const Escalation = () => import("./components/settings/Escalation.vue");

const routes = [
    {
        path: "/",
        component: Entry,
    },
    {
        // If it is "/dashboard", the active link is not working
        // If it is "", it overrides the "/" unexpectedly
        // Give a random name to solve the problem.
        path: "/empty",
        component: Layout,
        children: [
            {
                path: "",
                component: Dashboard,
                children: [
                    {
                        name: "DashboardHome",
                        path: "/dashboard",
                        component: DashboardHome,
                        children: [
                            {
                                path: "/dashboard/:id",
                                component: EmptyLayout,
                                children: [
                                    {
                                        path: "",
                                        component: Details,
                                    },
                                    {
                                        path: "/edit/:id",
                                        component: EditMonitor,
                                    },
                                ],
                            },
                        ],
                    },
                    {
                        path: "/add-websites",
                        component: AddWebsites,
                    },
                    {
                        path: "/add",
                        component: EditMonitor,
                        children: [
                            {
                                path: "/clone/:id",
                                component: EditMonitor,
                            },
                        ],
                    },
                    {
                        path: "/list",
                        component: List,
                    },
                    {
                        path: "/incidents",
                        component: Incidents,
                    },
                    {
                        path: "/reports",
                        component: Reports,
                    },
                    {
                        // Also takes an incident key such as 12@2026-12-20 22:56:01.123, which alerts carry
                        path: "/incidents/:incidentId",
                        component: Incident,
                    },
                    {
                        path: "/projects",
                        component: AllProjects,
                    },
                    {
                        path: "/projects/brand/:brandId",
                        component: BrandDetail,
                    },
                    {
                        path: "/errors",
                        component: Errors,
                    },
                    {
                        path: "/errors/releases",
                        component: ErrorReleases,
                    },
                    {
                        path: "/errors/speed",
                        component: WebVitals,
                    },
                    {
                        path: "/errors/projects",
                        component: ErrorProjects,
                    },
                    {
                        path: "/errors/projects/new",
                        component: ErrorProjectNew,
                    },
                    {
                        path: "/errors/projects/:projectId(\\d+)/setup",
                        component: ErrorProjectSetup,
                    },
                    {
                        path: "/errors/projects/:projectId(\\d+)/settings",
                        component: ErrorProjectSettings,
                    },
                    {
                        path: "/errors/:issueId(\\d+)",
                        component: ErrorIssue,
                    },
                    {
                        path: "/servers",
                        component: Servers,
                    },
                    {
                        path: "/servers/new",
                        component: ServerNew,
                    },
                    {
                        path: "/servers/:id(\\d+)",
                        component: ServerDetail,
                    },
                    {
                        path: "/servers/:id(\\d+)/projects/:projectId(\\d+)",
                        component: ServerProject,
                    },
                    {
                        path: "/runners",
                        component: Runners,
                    },
                    {
                        path: "/runners/runs",
                        component: RunnerRuns,
                    },
                    {
                        path: "/runners/runs/:runId(\\d+)",
                        component: RunnerRun,
                        // One page for all runs, so a click on another job does not rebuild the list of jobs and lose the focus
                        meta: { pageKey: "run" },
                    },
                    {
                        path: "/runners/repos",
                        component: RunnerRepos,
                    },
                    {
                        path: "/runners/repos/:owner/:name",
                        component: RunnerRepo,
                    },
                    {
                        path: "/runners/workflows",
                        component: RunnerWorkflows,
                    },
                    {
                        path: "/runners/workflows/view",
                        component: RunnerWorkflow,
                    },
                    {
                        path: "/runners/capacity",
                        component: RunnerCapacity,
                    },
                    {
                        path: "/runners/machines",
                        component: RunnerMachines,
                    },
                    {
                        path: "/runners/machines/:id(\\d+)",
                        component: ServerDetail,
                        props: { runner: true },
                    },
                    {
                        path: "/runners/new",
                        component: ServerNew,
                        props: { runner: true },
                    },
                    {
                        path: "/settings",
                        component: Settings,
                        children: [
                            {
                                path: "general",
                                component: General,
                            },
                            {
                                path: "appearance",
                                component: Appearance,
                            },
                            {
                                path: "notifications",
                                component: Notifications,
                            },
                            {
                                path: "alert-rules",
                                component: Escalation,
                            },
                            {
                                path: "mobile-app",
                                component: MobileApp,
                            },
                            {
                                path: "reverse-proxy",
                                component: ReverseProxy,
                            },
                            {
                                path: "tags",
                                component: Tags,
                            },
                            {
                                path: "monitor-history",
                                component: MonitorHistory,
                            },
                            {
                                path: "docker-hosts",
                                component: DockerHosts,
                            },
                            {
                                path: "remote-browsers",
                                component: RemoteBrowsers,
                            },
                            {
                                path: "security",
                                component: Security,
                            },
                            {
                                path: "team",
                                component: Team,
                            },
                            {
                                path: "api-keys",
                                component: APIKeys,
                            },
                            {
                                path: "proxies",
                                component: Proxies,
                            },
                            {
                                path: "about",
                                component: About,
                            },
                        ],
                    },
                    {
                        path: "/manage-status-page",
                        component: ManageStatusPage,
                    },
                    {
                        path: "/add-status-page",
                        component: AddStatusPage,
                    },
                    {
                        path: "/maintenance",
                        component: ManageMaintenance,
                    },
                    {
                        path: "/add-maintenance",
                        component: EditMaintenance,
                    },
                    {
                        path: "/maintenance/edit/:id",
                        component: EditMaintenance,
                    },
                    {
                        path: "/maintenance/clone/:id",
                        component: EditMaintenance,
                    },
                ],
            },
        ],
    },
    {
        path: "/reset-password",
        component: ResetPassword,
    },
    {
        path: "/get-app",
        component: GetApp,
    },
    {
        path: "/setup",
        component: Setup,
    },
    {
        path: "/setup-database",
        component: SetupDatabase,
    },
    {
        path: "/report/:token",
        component: BrandReport,
    },
    {
        path: "/status-page",
        component: StatusPage,
    },
    {
        path: "/status",
        component: StatusPage,
    },
    {
        path: "/status/:slug",
        component: StatusPage,
    },
    {
        path: "/:pathMatch(.*)*",
        component: NotFound,
    },
];

export const router = createRouter({
    linkActiveClass: "active",
    history: createWebHistory(),
    routes,
});
