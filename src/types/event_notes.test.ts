import {
    DEFAULT_EVENT_NOTE_SETTINGS,
    keyFromLabel,
    normalizeEventNoteSettings,
    formatIsoDate,
    isValidDateFormat,
    validateNewKey,
} from "./event_notes";

describe("event note settings", () => {
    it("uses the defaults when nothing is stored", () => {
        expect(normalizeEventNoteSettings(undefined)).toEqual(
            DEFAULT_EVENT_NOTE_SETTINGS
        );
    });

    it("keeps stored values and order, adds missing built-in fields", () => {
        const result = normalizeEventNoteSettings({
            folderName: "Meetings",
            defaultDurationMinutes: 30,
            fields: [
                {
                    key: "ort",
                    label: "Ort",
                    type: "text",
                    visible: true,
                    required: true,
                },
                {
                    key: "terminart",
                    label: "Art",
                    type: "select",
                    visible: true,
                    required: false,
                    builtin: true,
                    options: ["A"],
                },
            ],
        });
        expect(result.folderName).toBe("Meetings");
        expect(result.defaultDurationMinutes).toBe(30);
        expect(result.fields.map((f) => f.key)).toEqual([
            "ort",
            "terminart",
            "strasse",
            "plz",
            "teilnehmer",
        ]);
        expect(result.fields[1].options).toEqual(["A"]);
    });

    it("drops broken and reserved fields and bad values", () => {
        const result = normalizeEventNoteSettings({
            folderName: "  ",
            defaultDurationMinutes: -5,
            fields: [
                { key: "start" } as any,
                { key: "", type: "text" } as any,
                { key: "x", type: "unknown" } as any,
                null as any,
            ],
        });
        expect(result.folderName).toBe("Termine");
        expect(result.defaultDurationMinutes).toBe(60);
        expect(result.fields).toHaveLength(4);
    });

    it("derives property names from labels", () => {
        expect(keyFromLabel("Ort der Begehung")).toBe("ort_der_begehung");
        expect(keyFromLabel("Größe (m²)")).toBe("groesse_m");
    });

    it("validates new property names", () => {
        const fields = DEFAULT_EVENT_NOTE_SETTINGS.fields;
        expect(validateNewKey("ort", fields)).toBeNull();
        expect(validateNewKey("", fields)).toMatch(/angeben/);
        expect(validateNewKey("mit leerzeichen", fields)).toMatch(/nur/);
        expect(validateNewKey("start", fields)).toMatch(/reserviert/);
        expect(validateNewKey("plz", fields)).toMatch(/gibt es schon/);
    });
});

describe("file name date format", () => {
    it("formats ISO dates as day-month-year by default", () => {
        expect(
            formatIsoDate(
                "2026-12-01",
                DEFAULT_EVENT_NOTE_SETTINGS.filenameDateFormat
            )
        ).toBe("01-12-2026");
        expect(formatIsoDate("2026-12-01", "DD.MM.YYYY")).toBe("01.12.2026");
    });
    it("rejects formats without all tokens or with illegal characters", () => {
        expect(isValidDateFormat("DD-MM")).toBe(false);
        expect(isValidDateFormat("DD/MM/YYYY")).toBe(false);
        expect(isValidDateFormat("YYYY-MM-DD")).toBe(true);
        expect(formatIsoDate("2026-12-01", "DD/MM/YYYY")).toBe("2026-12-01");
    });
    it("falls back to the default when the stored format is invalid", () => {
        expect(
            normalizeEventNoteSettings({ filenameDateFormat: "x" } as any)
                .filenameDateFormat
        ).toBe("DD-MM-YYYY");
    });
});

describe("terminart as a list", () => {
    it("turns a stored single-choice terminart into a list, keeping its options", () => {
        const stored = {
            fields: [
                {
                    key: "terminart",
                    label: "Art",
                    type: "select",
                    visible: true,
                    required: false,
                    builtin: true,
                    options: ["A", "B"],
                },
            ],
        } as any;
        const field = normalizeEventNoteSettings(stored).fields.find(
            (f) => f.key === "terminart"
        )!;
        expect(field.type).toBe("list");
        expect(field.label).toBe("Art");
        expect(field.options).toEqual(["A", "B"]);
    });
});
