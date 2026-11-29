import { App, TFile, TFolder } from "obsidian";
import moment from "moment";
import { DailyNotes, fillTemplate } from "./dailyNotes";

const file = (name: string, parent: TFolder): TFile => {
    const f = new TFile();
    f.name = name;
    f.parent = parent;
    parent.children.push(f);
    return f;
};

const folder = (name: string, parent: TFolder | null): TFolder => {
    const f = new TFolder();
    f.name = name;
    f.parent = parent;
    parent?.children.push(f);
    return f;
};

type Options = { format?: string; folder?: string; template?: string };

function makeApp(
    root: TFolder,
    options: Options | null,
    periodic: (Options & { enabled: boolean }) | null = null
): App {
    const all: (TFile | TFolder)[] = [];
    const walk = (f: TFolder) => {
        for (const c of f.children) {
            all.push(c as TFile | TFolder);
            if (c instanceof TFolder) walk(c);
        }
    };
    walk(root);
    return {
        vault: {
            getRoot: () => root,
            getAbstractFileByPath: (p: string) =>
                all.find((f) => f.path === p) ?? null,
        },
        plugins: {
            getPlugin: (id: string) =>
                id === "periodic-notes" && periodic
                    ? { settings: { daily: periodic } }
                    : null,
        },
        internalPlugins: {
            getPluginById: (id: string) =>
                id === "daily-notes" && options
                    ? { instance: { options } }
                    : null,
        },
    } as unknown as App;
}

describe("DailyNotes", () => {
    it("uses defaults when no settings can be read", () => {
        const root = folder("", null);
        const dn = new DailyNotes({} as App);
        expect(dn.getSettings()).toEqual({
            format: "YYYY-MM-DD",
            folder: "",
            template: "",
        });
        expect(dn.getDateOfFile(file("2024-03-05.md", root))).toBe(
            "2024-03-05"
        );
    });

    it("reads core Daily notes settings", () => {
        const root = folder("", null);
        const dn = new DailyNotes(
            makeApp(root, { format: "DD.MM.YYYY", folder: " Journal " })
        );
        expect(dn.getSettings()).toEqual({
            format: "DD.MM.YYYY",
            folder: "Journal",
            template: "",
        });
    });

    it("prefers Periodic Notes settings when enabled", () => {
        const root = folder("", null);
        const app = makeApp(
            root,
            { format: "DD.MM.YYYY" },
            { enabled: true, format: "YYYYMMDD", folder: "Daily" }
        );
        expect(new DailyNotes(app).getSettings().format).toBe("YYYYMMDD");
    });

    it("ignores Periodic Notes settings when disabled", () => {
        const root = folder("", null);
        const app = makeApp(
            root,
            { format: "DD.MM.YYYY" },
            { enabled: false, format: "YYYYMMDD" }
        );
        expect(new DailyNotes(app).getSettings().format).toBe("DD.MM.YYYY");
    });

    it("parses dates only from strictly matching file names", () => {
        const root = folder("", null);
        const dn = new DailyNotes(
            makeApp(root, { format: "YYYY/MM/DD.MM.YYYY" })
        );
        expect(dn.getDateOfFile(file("05.03.2024.md", root))).toBe(
            "2024-03-05"
        );
        expect(dn.getDateOfFile(file("Meeting notes.md", root))).toBeNull();
        expect(dn.getDateOfFile(file("5.3.2024.md", root))).toBeNull();
    });

    it("finds all daily notes recursively, also in the vault root", () => {
        const root = folder("", null);
        const sub = folder("2024", root);
        file("2024-01-01.md", root);
        file("2024-01-02.md", sub);
        file("other.md", sub);
        file("2024-01-03.pdf", sub);
        const notes = new DailyNotes(makeApp(root, {})).getAll();
        expect([...notes.keys()].sort()).toEqual(["2024-01-01", "2024-01-02"]);
    });

    it("throws a helpful error when the folder is missing", () => {
        const root = folder("", null);
        const dn = new DailyNotes(makeApp(root, { folder: "Missing" }));
        expect(() => dn.getAll()).toThrow(/Missing/);
    });

    it("gets a note by date", () => {
        const root = folder("", null);
        const journal = folder("Journal", root);
        const note = file("05.03.2024.md", journal);
        const dn = new DailyNotes(
            makeApp(root, { format: "DD.MM.YYYY", folder: "Journal" })
        );
        expect(dn.get("2024-03-05")).toBe(note);
        expect(dn.get("2024-03-06")).toBeNull();
    });
});

describe("fillTemplate", () => {
    it("replaces the template variables of the Daily notes plugin", () => {
        const day = moment("2024-03-05", "YYYY-MM-DD");
        const now = moment("2000-01-01 14:30:00", "YYYY-MM-DD HH:mm:ss");
        const result = fillTemplate(
            [
                "{{date}}",
                "{{title}}",
                "{{time}}",
                "{{date:dddd}}",
                "{{date+1d:YYYY-MM-DD}}",
                "{{yesterday}}",
                "{{tomorrow}}",
            ].join("\n"),
            day,
            "YYYY-MM-DD",
            "2024-03-05",
            now
        );
        expect(result.split("\n")).toEqual([
            "2024-03-05",
            "2024-03-05",
            "14:30",
            "Tuesday",
            "2024-03-06",
            "2024-03-04",
            "2024-03-06",
        ]);
    });
});
