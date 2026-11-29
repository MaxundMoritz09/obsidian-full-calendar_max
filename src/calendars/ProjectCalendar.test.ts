import { TAbstractFile, TFile, TFolder } from "obsidian";
import { ObsidianInterface } from "src/ObsidianAdapter";
import { OFCEvent } from "src/types";
import { DEFAULT_EVENT_NOTE_SETTINGS } from "../types/event_notes";
import EventCache from "../core/EventCache";
import ProjectCalendar, {
    eventFromFrontmatter,
    linkTarget,
    normalizeDateValue,
    writeEventToProjectFrontmatter,
} from "./ProjectCalendar";

const settings = DEFAULT_EVENT_NOTE_SETTINGS;

// A tiny in-memory vault: folders, files and their frontmatter.
class FakeVault {
    root = new TFolder();
    frontmatter = new Map<string, Record<string, unknown>>();

    folder(path: string): TFolder {
        let current = this.root;
        for (const part of path.split("/").filter(Boolean)) {
            let next = current.children.find(
                (c): c is TFolder => c instanceof TFolder && c.name === part
            );
            if (!next) {
                next = new TFolder();
                next.name = part;
                next.parent = current;
                current.children.push(next);
            }
            current = next;
        }
        return current;
    }

    file(path: string, fm: Record<string, unknown> = {}): TFile {
        const idx = path.lastIndexOf("/");
        const parent = this.folder(path.slice(0, idx));
        const f = new TFile();
        f.name = path.slice(idx + 1);
        f.parent = parent;
        parent.children.push(f);
        this.frontmatter.set(f.path, fm);
        return f;
    }

    all(folder: TFolder = this.root): TAbstractFile[] {
        return folder.children.flatMap((c) =>
            c instanceof TFolder ? [c, ...this.all(c)] : [c]
        );
    }

    get(path: string): TAbstractFile | null {
        return this.all().find((f) => f.path === path) || null;
    }

    obsidian(): ObsidianInterface {
        const vault = this;
        return {
            getAbstractFileByPath: (p) => vault.get(p),
            getFileByPath: (p) => {
                const f = vault.get(p);
                return f instanceof TFile ? f : null;
            },
            getMetadata: (f) => ({
                frontmatter: vault.frontmatter.get(f.path),
            }),
            waitForMetadata: jest.fn(),
            read: jest.fn(),
            process: jest.fn(),
            rewrite: jest.fn(),
            create: jest.fn(async (p: string) => vault.file(p)),
            processFrontMatter: jest.fn(async (f: TFile, fn) => {
                const fm = { ...(vault.frontmatter.get(f.path) || {}) };
                fn(fm);
                vault.frontmatter.set(f.path, fm);
            }),
            ensureFolder: jest.fn(async (p: string) => {
                vault.folder(p);
            }),
            rename: jest.fn(async (f: TFile, newPath: string) => {
                const fm = vault.frontmatter.get(f.path);
                vault.frontmatter.delete(f.path);
                if (f.parent) {
                    f.parent.children = f.parent.children.filter(
                        (c) => c !== f
                    );
                }
                const idx = newPath.lastIndexOf("/");
                const parent = vault.folder(newPath.slice(0, idx));
                f.name = newPath.slice(idx + 1);
                f.parent = parent;
                parent.children.push(f);
                vault.frontmatter.set(f.path, fm || {});
            }),
            delete: jest.fn(),
            resolveLink: (link: string) =>
                (vault
                    .all()
                    .find(
                        (f) =>
                            f instanceof TFile &&
                            (f.basename === link || f.path === `${link}.md`)
                    ) as TFile) || null,
            linkText: (f: TFile) => f.basename,
        };
    }
}

function setup() {
    const vault = new FakeVault();
    vault.file("Projekte/Projekt X/Projekt X.md");
    vault.file("Projekte/Projekt X/Unterlagen/Plan.md");
    vault.file("Projekte/Projekt Y/Projekt Y.md");
    vault.folder("Projekte/Kein Projekt"); // folder without project note
    vault.file("Befunde/Befund A/Befund A.md");
    vault.file("Projekte/Projekt X/Termine/2026-12-03 Baubesprechung.md", {
        titel: "Baubesprechung",
        projekt: "[[Projekt X]]",
        terminart: "Baubesprechung",
        start: "2026-12-03T10:00",
        ende: "2026-12-03T11:30",
        teilnehmer: ["[[Anna Muster]]"],
        notiz: "bleibt erhalten",
    });
    const obsidian = vault.obsidian();
    const projekte = new ProjectCalendar(
        obsidian,
        "#ff0000",
        "Projekte",
        () => settings
    );
    const befunde = new ProjectCalendar(
        obsidian,
        "#00ff00",
        "Befunde",
        () => settings
    );
    return { vault, obsidian, projekte, befunde };
}

const event = (overrides: Partial<OFCEvent> = {}): OFCEvent =>
    ({
        title: "Abnahme Dach",
        type: "single",
        allDay: false,
        date: "2026-12-10",
        endDate: null,
        startTime: "09:00",
        endTime: "10:00",
        meta: { projekt: "[[Projekt Y]]", terminart: "Abnahme" },
        ...overrides,
    } as OFCEvent);

describe("helpers", () => {
    it("extracts link targets", () => {
        expect(linkTarget("[[Projekt X]]")).toBe("Projekt X");
        expect(linkTarget("[[Projekte/Projekt X/Projekt X|X]]")).toBe(
            "Projekte/Projekt X/Projekt X"
        );
        expect(linkTarget("Projekt X")).toBe("Projekt X");
        expect(linkTarget("")).toBeNull();
        expect(linkTarget(42)).toBeNull();
    });

    it("normalizes date values", () => {
        expect(normalizeDateValue("2026-12-03")).toBe("2026-12-03");
        expect(normalizeDateValue("2026-12-03T10:00")).toBe("2026-12-03T10:00");
        expect(normalizeDateValue("2026-12-03T10:00:00")).toBe(
            "2026-12-03T10:00"
        );
        expect(normalizeDateValue("2026-12-03 10:00")).toBe("2026-12-03T10:00");
        expect(normalizeDateValue("morgen")).toBeNull();
        expect(normalizeDateValue(undefined)).toBeNull();
    });
});

describe("eventFromFrontmatter", () => {
    it("reads a timed event with its properties", () => {
        expect(
            eventFromFrontmatter(
                {
                    titel: "Termin",
                    projekt: "[[Projekt X]]",
                    start: "2026-12-03T10:00",
                    ende: "2026-12-04T09:00",
                    plz: "4020",
                    unknown: "ignored",
                },
                "file name",
                settings
            )
        ).toEqual({
            title: "Termin",
            type: "single",
            allDay: false,
            date: "2026-12-03",
            endDate: "2026-12-04",
            startTime: "10:00",
            endTime: "09:00",
            meta: { projekt: "[[Projekt X]]", plz: "4020" },
        });
    });

    it("uses the default duration and the file name as fallbacks", () => {
        const e = eventFromFrontmatter(
            { start: "2026-12-03T23:30" },
            "2026-12-03 Spät",
            settings
        );
        expect(e).toMatchObject({
            title: "2026-12-03 Spät",
            date: "2026-12-03",
            startTime: "23:30",
            endDate: "2026-12-04",
            endTime: "00:30",
        });
    });

    it("treats a date without time as all-day with an inclusive end", () => {
        expect(
            eventFromFrontmatter(
                { titel: "Urlaub", start: "2026-12-03", ende: "2026-12-05" },
                "",
                settings
            )
        ).toMatchObject({
            allDay: true,
            date: "2026-12-03",
            endDate: "2026-12-06",
        });
    });

    it("ignores notes without a valid start", () => {
        expect(eventFromFrontmatter({ titel: "x" }, "", settings)).toBeNull();
    });

    it("round-trips through the frontmatter writer", () => {
        const fm = {
            titel: "Urlaub",
            start: "2026-12-03",
            ende: "2026-12-05",
            projekt: "[[Projekt X]]",
        };
        const e = eventFromFrontmatter(fm, "", settings)!;
        const out: Record<string, unknown> = {};
        writeEventToProjectFrontmatter(out, e, settings.fields);
        expect(out).toEqual(fm);
    });
});

describe("writeEventToProjectFrontmatter", () => {
    it("writes core and configured fields, removes cleared ones, keeps others", () => {
        const fm: Record<string, unknown> = {
            titel: "Alt",
            strasse: "Alte Straße 1",
            notiz: "bleibt",
        };
        writeEventToProjectFrontmatter(
            fm,
            event({
                meta: {
                    projekt: "[[Projekt Y]]",
                    terminart: "Abnahme",
                    strasse: "",
                    teilnehmer: ["[[Anna Muster]]", "[[Ben Beispiel]]"],
                },
            }),
            settings.fields
        );
        expect(fm).toEqual({
            titel: "Abnahme Dach",
            projekt: "[[Projekt Y]]",
            start: "2026-12-10T09:00",
            ende: "2026-12-10T10:00",
            terminart: "Abnahme",
            teilnehmer: ["[[Anna Muster]]", "[[Ben Beispiel]]"],
            notiz: "bleibt",
        });
    });

    it("refuses recurring events", () => {
        expect(() =>
            writeEventToProjectFrontmatter(
                {},
                {
                    title: "x",
                    type: "recurring",
                    daysOfWeek: ["M"],
                    allDay: true,
                } as OFCEvent,
                []
            )
        ).toThrow(/Wiederkehrende/);
    });
});

describe("ProjectCalendar", () => {
    it("finds only folders with a note of the same name as projects", () => {
        const { projekte } = setup();
        expect(projekte.getProjects().map((p) => p.name)).toEqual([
            "Projekt X",
            "Projekt Y",
        ]);
    });

    it("only contains notes in the Termine folder of a project", () => {
        const { projekte } = setup();
        expect(
            projekte.containsPath("Projekte/Projekt X/Termine/a.md")
        ).toBeTruthy();
        expect(
            projekte.containsPath("Projekte/Projekt X/Unterlagen/Plan.md")
        ).toBeFalsy();
        expect(
            projekte.containsPath("Projekte/Projekt X/Projekt X.md")
        ).toBeFalsy();
        expect(projekte.containsPath("Projekte/Termine/a.md")).toBeFalsy();
        expect(
            projekte.containsPath("Befunde/Befund A/Termine/a.md")
        ).toBeFalsy();
        expect(
            projekte.containsPath("ProjekteAlt/Projekt X/Termine/a.md")
        ).toBeFalsy();
    });

    it("reads events", async () => {
        const { projekte } = setup();
        const events = await projekte.getEvents();
        expect(events).toHaveLength(1);
        expect(events[0][0]).toMatchObject({
            title: "Baubesprechung",
            date: "2026-12-03",
            startTime: "10:00",
            endTime: "11:30",
            meta: {
                projekt: "[[Projekt X]]",
                terminart: "Baubesprechung",
                teilnehmer: ["[[Anna Muster]]"],
            },
        });
        expect(events[0][1].file.path).toBe(
            "Projekte/Projekt X/Termine/2026-12-03 Baubesprechung.md"
        );
    });

    it("creates an event note and its Termine folder", async () => {
        const { projekte, vault, obsidian } = setup();
        const loc = await projekte.createEvent(event());
        const path = "Projekte/Projekt Y/Termine/10-12-2026 Abnahme Dach.md";
        expect(loc.file.path).toBe(path);
        expect(obsidian.ensureFolder).toHaveBeenCalledWith(
            "Projekte/Projekt Y/Termine"
        );
        expect(vault.frontmatter.get(path)).toEqual({
            titel: "Abnahme Dach",
            projekt: "[[Projekt Y]]",
            start: "2026-12-10T09:00",
            ende: "2026-12-10T10:00",
            terminart: "Abnahme",
            tags: ["Termin"],
        });
    });

    it("refuses events without a project of this calendar", async () => {
        const { projekte } = setup();
        await expect(projekte.createEvent(event({ meta: {} }))).rejects.toThrow(
            /Projekt/
        );
        await expect(
            projekte.createEvent(event({ meta: { projekt: "[[Befund A]]" } }))
        ).rejects.toThrow(/Projekt/);
    });

    it("moves the note when the project changes and keeps other properties", async () => {
        const { projekte, vault } = setup();
        const oldPath =
            "Projekte/Projekt X/Termine/2026-12-03 Baubesprechung.md";
        const [[existing]] = await projekte.getEvents();
        const updateCache = jest.fn();
        await projekte.modifyEvent(
            { path: oldPath, lineNumber: undefined },
            {
                ...existing,
                meta: { ...existing.meta, projekt: "[[Projekt Y]]" },
            },
            updateCache
        );
        const newPath =
            "Projekte/Projekt Y/Termine/03-12-2026 Baubesprechung.md";
        expect(updateCache).toHaveBeenCalledWith({
            file: { path: newPath },
            lineNumber: undefined,
        });
        expect(vault.get(oldPath)).toBeNull();
        expect(vault.frontmatter.get(newPath)).toMatchObject({
            projekt: "[[Projekt Y]]",
            notiz: "bleibt erhalten",
        });
    });

    it("moves an event to another project calendar", async () => {
        const { projekte, befunde, vault } = setup();
        const oldPath =
            "Projekte/Projekt X/Termine/2026-12-03 Baubesprechung.md";
        const [[existing]] = await projekte.getEvents();
        const updateCache = jest.fn();
        await projekte.move(
            { path: oldPath, lineNumber: undefined },
            befunde,
            { ...existing, meta: { projekt: "[[Befund A]]" } },
            updateCache
        );
        const newPath = "Befunde/Befund A/Termine/03-12-2026 Baubesprechung.md";
        expect(updateCache.mock.calls[0][0].file.path).toBe(newPath);
        expect(vault.get(newPath)).not.toBeNull();
        expect(befunde.containsPath(newPath)).toBeTruthy();
    });
});

describe("ProjectCalendar in the event cache", () => {
    it("creates, edits and moves events between calendars", async () => {
        const { obsidian, vault } = setup();
        const cache = new EventCache({
            local: () => null,
            dailynote: () => null,
            ical: () => null,
            caldav: () => null,
            FOR_TEST_ONLY: () => null,
            project: (info) =>
                info.type === "project"
                    ? new ProjectCalendar(
                          obsidian,
                          info.color,
                          info.directory,
                          () => settings
                      )
                    : null,
        });
        cache.reset([
            { type: "project", directory: "Projekte", color: "#f00" },
            { type: "project", directory: "Befunde", color: "#0f0" },
        ]);
        await cache.populate();
        expect(cache.getAllEvents()[0].events).toHaveLength(1);

        await cache.addEvent("project::Projekte", event());
        const created = "Projekte/Projekt Y/Termine/10-12-2026 Abnahme Dach.md";
        expect(vault.get(created)).not.toBeNull();

        const id = cache
            .getAllEvents()[0]
            .events.find((e) => e.event.title === "Abnahme Dach")!.id;
        const moved = event({
            meta: { projekt: "[[Befund A]]", terminart: "Besichtigung" },
        });
        await cache.moveEventToCalendar(id, "project::Befunde", moved);
        await cache.updateEventWithId(id, moved);

        const target = "Befunde/Befund A/Termine/10-12-2026 Abnahme Dach.md";
        expect(vault.get(created)).toBeNull();
        expect(vault.frontmatter.get(target)).toMatchObject({
            projekt: "[[Befund A]]",
            terminart: "Besichtigung",
        });
        expect(cache.getInfoForEditableEvent(id).calendar.id).toBe(
            "project::Befunde"
        );
    });
});
