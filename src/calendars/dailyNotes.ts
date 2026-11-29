/**
 * Access to the user's daily notes.
 *
 * This replaces the unmaintained `obsidian-daily-notes-interface` package.
 * Obsidian has no public API for the settings of the core "Daily notes"
 * plugin, so reading them needs internal APIs. All of that access lives in
 * `readSettings()` below and is fully defensive: if Obsidian changes its
 * internals, the defaults are used instead of crashing the plugin.
 */
import {
    App,
    moment as obsidianMoment,
    normalizePath,
    Notice,
    TFile,
    TFolder,
    Vault,
} from "obsidian";
import type MomentFactory from "moment";

// Obsidian ships moment with the user's locale already configured. Using it
// (instead of a bundled copy) keeps localized formats such as "dddd" in sync
// with the core Daily notes plugin.
const moment = obsidianMoment as unknown as typeof MomentFactory;
type Moment = ReturnType<typeof MomentFactory>;

/** Date format used internally by Full Calendar for event dates. */
export const ISO_DATE_FORMAT = "YYYY-MM-DD";
const DEFAULT_DAILY_NOTE_FORMAT = "YYYY-MM-DD";

export interface DailyNoteSettings {
    /** moment.js format of the daily note file name (may contain folders). */
    format: string;
    /** Folder that contains the daily notes. "" means the vault root. */
    folder: string;
    /** Path to the template file, or "" for none. */
    template: string;
}

type RawSettings = { format?: unknown; folder?: unknown; template?: unknown };

const asTrimmedString = (v: unknown): string =>
    typeof v === "string" ? v.trim() : "";

/**
 * Read the daily note settings from the Periodic Notes community plugin, if it
 * is installed and has daily notes enabled, otherwise from the core Daily
 * notes plugin.
 */
function readSettings(app: App): RawSettings {
    try {
        const internal = app as unknown as {
            plugins?: {
                getPlugin?: (id: string) => {
                    settings?: {
                        daily?: RawSettings & { enabled?: boolean };
                    };
                } | null;
            };
            internalPlugins?: {
                getPluginById?: (id: string) => {
                    enabled?: boolean;
                    instance?: { options?: RawSettings };
                } | null;
            };
        };
        const periodic =
            internal.plugins?.getPlugin?.("periodic-notes")?.settings?.daily;
        if (periodic?.enabled) {
            return periodic;
        }
        return (
            internal.internalPlugins?.getPluginById?.("daily-notes")?.instance
                ?.options ?? {}
        );
    } catch (e) {
        console.warn(
            "Full Calendar Max: could not read daily note settings.",
            e
        );
        return {};
    }
}

export class DailyNotes {
    private app: App;

    constructor(app: App) {
        this.app = app;
    }

    getSettings(): DailyNoteSettings {
        const raw = readSettings(this.app);
        return {
            format: asTrimmedString(raw.format) || DEFAULT_DAILY_NOTE_FORMAT,
            folder: asTrimmedString(raw.folder),
            template: asTrimmedString(raw.template),
        };
    }

    /**
     * Parse the date of a daily note from its file name.
     * @returns the date as YYYY-MM-DD, or null if the file is no daily note.
     */
    getDateOfFile(file: TFile): string | null {
        const { format } = this.getSettings();
        // The format may contain folders ("YYYY/MM/YYYY-MM-DD"); the file
        // name only matches the last segment.
        const nameFormat = format.split("/").pop() || format;
        const date = moment(file.basename, nameFormat, true);
        return date.isValid() ? date.format(ISO_DATE_FORMAT) : null;
    }

    private getFolder(): TFolder {
        const { folder } = this.getSettings();
        const path = normalizePath(folder || "/");
        const abstract =
            path === "/"
                ? this.app.vault.getRoot()
                : this.app.vault.getAbstractFileByPath(path);
        if (!(abstract instanceof TFolder)) {
            throw new Error(
                `Daily notes folder "${folder}" does not exist. Check the settings of the Daily notes plugin.`
            );
        }
        return abstract;
    }

    /** All daily notes in the vault, keyed by their date (YYYY-MM-DD). */
    getAll(): Map<string, TFile> {
        const notes = new Map<string, TFile>();
        Vault.recurseChildren(this.getFolder(), (f) => {
            if (f instanceof TFile && f.extension === "md") {
                const date = this.getDateOfFile(f);
                if (date) {
                    notes.set(date, f);
                }
            }
        });
        return notes;
    }

    /** The daily note for a date (YYYY-MM-DD), or null if it doesn't exist. */
    get(date: string): TFile | null {
        const { folder, format } = this.getSettings();
        // Fast path: the note is where the Daily notes plugin would put it.
        const expected = this.app.vault.getAbstractFileByPath(
            this.pathFor(folder, moment(date, ISO_DATE_FORMAT).format(format))
        );
        if (expected instanceof TFile) {
            return expected;
        }
        return this.getAll().get(date) ?? null;
    }

    /** Return the daily note for a date (YYYY-MM-DD), creating it if needed. */
    async getOrCreate(date: string): Promise<TFile> {
        return this.get(date) ?? (await this.create(date));
    }

    private pathFor(folder: string, filename: string): string {
        const name = filename.endsWith(".md") ? filename : `${filename}.md`;
        return normalizePath(folder ? `${folder}/${name}` : name);
    }

    private async ensureFolderExists(path: string): Promise<void> {
        const dir = path.split("/").slice(0, -1).join("/");
        if (dir && !this.app.vault.getAbstractFileByPath(dir)) {
            await this.app.vault.createFolder(dir);
        }
    }

    private async readTemplate(template: string): Promise<string> {
        if (!template) {
            return "";
        }
        const file = this.app.metadataCache.getFirstLinkpathDest(
            normalizePath(template),
            ""
        );
        if (!file) {
            new Notice(`Daily note template "${template}" was not found.`);
            return "";
        }
        return this.app.vault.cachedRead(file);
    }

    /**
     * Create the daily note for a date (YYYY-MM-DD). Mirrors the template
     * variables of the core Daily notes plugin ({{date}}, {{time}},
     * {{title}}, {{date:FORMAT}}, {{date+1d:FORMAT}}, {{yesterday}},
     * {{tomorrow}}).
     */
    async create(date: string): Promise<TFile> {
        const { format, folder, template } = this.getSettings();
        const day = moment(date, ISO_DATE_FORMAT);
        const filename = day.format(format);
        const path = this.pathFor(folder, filename);
        await this.ensureFolderExists(path);

        const contents = fillTemplate(
            await this.readTemplate(template),
            day,
            format,
            filename
        );
        return this.app.vault.create(path, contents);
    }
}

export function fillTemplate(
    template: string,
    day: Moment,
    format: string,
    filename: string,
    now: Moment = moment()
): string {
    return template
        .replace(/{{\s*date\s*}}/gi, filename)
        .replace(/{{\s*time\s*}}/gi, now.format("HH:mm"))
        .replace(/{{\s*title\s*}}/gi, filename)
        .replace(
            /{{\s*(date|time)\s*(([+-]\d+)([yqmwdhs]))?\s*(:.+?)?}}/gi,
            (_, _timeOrDate, calc, timeDelta, unit, momentFormat) => {
                const current = day.clone().set({
                    hour: now.get("hour"),
                    minute: now.get("minute"),
                    second: now.get("second"),
                });
                if (calc) {
                    current.add(parseInt(timeDelta, 10), unit);
                }
                if (momentFormat) {
                    return current.format(momentFormat.substring(1).trim());
                }
                return current.format(format);
            }
        )
        .replace(
            /{{\s*yesterday\s*}}/gi,
            day.clone().subtract(1, "day").format(format)
        )
        .replace(
            /{{\s*tomorrow\s*}}/gi,
            day.clone().add(1, "day").format(format)
        );
}
