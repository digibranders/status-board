import type { Monitor } from "../store/monitorState";
import { monitorsUsingChannel } from "./usage";

function monitor(id: number, name: string, notificationIDList?: Record<string, boolean>): Monitor {
    return { id, name, type: "http", active: true, severity: "normal", interval: 60, notificationIDList };
}

describe("monitorsUsingChannel()", () => {
    it("returns monitors that have the channel on, sorted by name ignoring case", () => {
        const monitors = {
            1: monitor(1, "Blog", { "4": true }),
            2: monitor(2, "alerts-api", { "4": true, "5": true }),
            3: monitor(3, "Payments API", { "5": true }),
        };
        expect(monitorsUsingChannel(monitors, 4).map((m) => m.name)).toEqual(["alerts-api", "Blog"]);
    });

    it("ignores false values and missing lists", () => {
        const monitors = {
            1: monitor(1, "Storefront", { "4": false }),
            2: monitor(2, "Checkout"),
        };
        expect(monitorsUsingChannel(monitors, 4)).toEqual([]);
    });
});
