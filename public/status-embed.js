/*
 * Shows a banner on your own site while a status page has an open incident:
 * <script src="https://<statusboard>/status-embed.js" data-page="<slug>" defer></script>
 */
(function () {
    const script = document.currentScript;
    const page = script && script.dataset.page;
    if (!page) {
        return;
    }
    const base = new URL(script.src).origin;
    const slug = encodeURIComponent(page);
    fetch(`${base}/api/status-page/${slug}/banner`)
        .then((res) => (res.ok ? res.json() : { incident: null }))
        .then(({ incident }) => {
            if (!incident) {
                return;
            }
            const link = document.createElement("a");
            link.href = `${base}/status/${slug}`;
            link.textContent = incident.title;
            link.setAttribute("role", "status");
            link.style.cssText =
                "display:block;padding:10px 16px;text-align:center;font:500 14px/1.4 system-ui,sans-serif;" +
                `color:#fff;background:${incident.style === "danger" ? "#b91c1c" : "#92400e"};text-decoration:underline`;
            document.body.prepend(link);
        })
        .catch(() => {
            // The client's site must never break because of its status banner
        });
})();
