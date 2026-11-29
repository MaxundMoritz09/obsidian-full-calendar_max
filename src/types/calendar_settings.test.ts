import { parseCalendarInfo } from "./calendar_settings";

describe("calendar settings", () => {
    it("keeps an optional display name", () => {
        expect(
            parseCalendarInfo({
                type: "project",
                directory: "Projekte",
                color: "#ff0000",
                label: "Bauprojekte",
            })
        ).toEqual({
            type: "project",
            directory: "Projekte",
            color: "#ff0000",
            label: "Bauprojekte",
        });
    });

    it("works without a display name", () => {
        expect(
            parseCalendarInfo({
                type: "local",
                directory: "Termine",
                color: "#ff0000",
            })
        ).toEqual({ type: "local", directory: "Termine", color: "#ff0000" });
    });
});
