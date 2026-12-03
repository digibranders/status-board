import { deleteChannel, saveChannel, testChannel } from "./api";

describe("saveChannel()", () => {
    it("passes the notification and id through and returns the id", async () => {
        const request = jest.fn().mockResolvedValue({ ok: true, id: 12 });
        const notification = { name: "Oncall mail", type: "smtp" };

        await expect(saveChannel(request, notification, null)).resolves.toBe(12);
        expect(request).toHaveBeenCalledWith("addNotification", notification, null);
    });

    it("sends the id when editing", async () => {
        const request = jest.fn().mockResolvedValue({ ok: true, id: 5 });
        await saveChannel(request, { name: "Ops Teams" }, 5);
        expect(request).toHaveBeenCalledWith("addNotification", { name: "Ops Teams" }, 5);
    });

    it("refreshes the monitor list after saving with applyExisting", async () => {
        const request = jest.fn().mockResolvedValueOnce({ ok: true, id: 8 }).mockResolvedValueOnce({ ok: true });

        await expect(saveChannel(request, { name: "Ops Teams", applyExisting: true }, null)).resolves.toBe(8);
        expect(request.mock.calls.map((call) => call[0])).toEqual(["addNotification", "getMonitorList"]);
    });

    it("does not refresh the monitor list without applyExisting", async () => {
        const request = jest.fn().mockResolvedValue({ ok: true, id: 8 });
        await saveChannel(request, { name: "A", applyExisting: false }, null);
        await saveChannel(request, { name: "B" }, null);
        expect(request.mock.calls.map((call) => call[0])).toEqual(["addNotification", "addNotification"]);
    });

    it("still returns the id when the monitor list refresh fails", async () => {
        const request = jest.fn().mockResolvedValueOnce({ ok: true, id: 8 }).mockRejectedValueOnce(new Error("The server did not answer in time"));
        await expect(saveChannel(request, { applyExisting: true }, null)).resolves.toBe(8);
    });

    it("throws when the server returns no id", async () => {
        const request = jest.fn().mockResolvedValue({ ok: true });
        await expect(saveChannel(request, {}, null)).rejects.toThrow("The server did not return the channel id");
    });
});

describe("testChannel()", () => {
    it("returns the provider message", async () => {
        const request = jest.fn().mockResolvedValue({ ok: true, msg: "Sent Successfully." });
        const notification = { name: "Pager hook" };

        await expect(testChannel(request, notification)).resolves.toBe("Sent Successfully.");
        expect(request).toHaveBeenCalledWith("testNotification", notification);
    });

    it("falls back to a default message", async () => {
        const request = jest.fn().mockResolvedValue({ ok: true, msg: "" });
        await expect(testChannel(request, {})).resolves.toBe("Test sent");
    });
});

describe("deleteChannel()", () => {
    it("emits deleteNotification with the id", async () => {
        const request = jest.fn().mockResolvedValue({ ok: true });
        await deleteChannel(request, 9);
        expect(request).toHaveBeenCalledWith("deleteNotification", 9);
    });
});
