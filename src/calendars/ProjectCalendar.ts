/**
 * A calendar whose events live in the "Termine" subfolder of project folders.
 *
 *   <root>/<Project>/<Project>.md        project note (same name as folder)
 *   <root>/<Project>/<folderName>/*.md   event notes
 *
 * Event notes store their data as plain Obsidian properties (see
 * CORE_KEYS and the configurable fields in EventNoteSettings), so they can
 * be read and edited without this plugin.
 */
import { TFile, TFolder } from "obsidian";
import { DateTime } from "luxon";
import { EventPathLocation } from "../core/EventStore";
import { ObsidianInterface } from "../ObsidianAdapter";
import { EventLocation, OFCEvent } from "../types";
import {
    CORE_KEYS,
    EventNoteSettings,
    FieldDefinition,
} from "../types/event_notes";
import { EditableCalendar, EditableEventResponse } from "./EditableCalendar";
import { filenameForEvent } from "./FullNoteCalendar";
import { addTagToFrontmatter } from "./frontmatter";

export type Project = {
    /** Project name = folder name = note basename. */
    name: string;
    /** Path of the project folder. */
    folderPath: string;
    /** The project note. */
    note: TFile;
};

type Frontmatter = Record<string, unknown>;

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(:\d{2}(\.\d+)?)?$/;

/** Strip [[ ]] and an alias from a link value. */
export function linkTarget(value: unknown): string | null {
    if (typeof value !== "string") {
        return null;
    }
    const match = value
        .trim()
        .match(/^\[\[([^\]|#]+)(#[^\]|]*)?(\|[^\]]*)?\]\]$/);
    const target = (match ? match[1] : value).trim();
    return target || null;
}

/** Normalize a date or datetime property to "YYYY-MM-DD[THH:mm]". */
export function normalizeDateValue(value: unknown): string | null {
    if (value instanceof Date && !isNaN(value.getTime())) {
        const dt = DateTime.fromJSDate(value);
        const hasTime = dt.hour !== 0 || dt.minute !== 0;
        return dt.toFormat(hasTime ? "yyyy-MM-dd'T'HH:mm" : "yyyy-MM-dd");
    }
    if (typeof value !== "string") {
        return null;
    }
    const v = value.trim();
    if (DATE_RE.test(v)) {
        return v;
    }
    const m = v.match(DATETIME_RE);
    return m ? `${m[1]}T${m[2]}` : null;
}

const addDays = (date: string, days: number) =>
    DateTime.fromISO(date).plus({ days }).toISODate() as string;

const isEmpty = (v: unknown) =>
    v === undefined ||
    v === null ||
    v === "" ||
    (Array.isArray(v) && v.length === 0);

/**
 * Convert the properties of an event note into the plugin's event format.
 * All-day events store an inclusive end date in the note, while the plugin
 * (like FullCalendar) uses an exclusive one.
 */
export function eventFromFrontmatter(
    fm: Frontmatter,
    fallbackTitle: string,
    settings: EventNoteSettings
): OFCEvent | null {
    const start = normalizeDateValue(fm[CORE_KEYS.start]);
    if (!start) {
        return null;
    }
    const end = normalizeDateValue(fm[CORE_KEYS.end]);
    const rawTitle = fm[CORE_KEYS.title];
    const title =
        typeof rawTitle === "string" && rawTitle.trim()
            ? rawTitle.trim()
            : fallbackTitle;

    const meta: Record<string, unknown> = {};
    if (!isEmpty(fm[CORE_KEYS.project])) {
        meta[CORE_KEYS.project] = fm[CORE_KEYS.project];
    }
    for (const field of settings.fields) {
        if (!isEmpty(fm[field.key])) {
            meta[field.key] = fm[field.key];
        }
    }

    const [startDate, startTime] = start.split("T");
    if (!startTime) {
        const endDate = end ? end.split("T")[0] : null;
        return {
            title,
            meta,
            type: "single",
            allDay: true,
            date: startDate,
            endDate:
                endDate && endDate > startDate ? addDays(endDate, 1) : null,
        };
    }

    let endDate: string | null = null;
    let endTime: string;
    if (end && end.includes("T")) {
        const [d, t] = end.split("T");
        endDate = d !== startDate ? d : null;
        endTime = t;
    } else {
        const dt = DateTime.fromISO(start).plus({
            minutes: settings.defaultDurationMinutes,
        });
        const d = dt.toISODate() as string;
        endDate = d !== startDate ? d : null;
        endTime = dt.toFormat("HH:mm");
    }
    return {
        title,
        meta,
        type: "single",
        allDay: false,
        date: startDate,
        endDate,
        startTime,
        endTime,
    };
}

/**
 * Write an event into the frontmatter of its note. Configured fields that
 * are empty are removed; any other property of the note is kept.
 */
export function writeEventToProjectFrontmatter(
    fm: Frontmatter,
    event: OFCEvent,
    fields: FieldDefinition[]
): void {
    if (event.type !== "single" && event.type !== undefined) {
        throw new Error(
            "Wiederkehrende Termine werden in Projektkalendern nicht unterstützt."
        );
    }
    const meta = event.meta || {};
    fm[CORE_KEYS.title] = event.title;
    if (isEmpty(meta[CORE_KEYS.project])) {
        delete fm[CORE_KEYS.project];
    } else {
        fm[CORE_KEYS.project] = meta[CORE_KEYS.project];
    }

    if (event.allDay) {
        fm[CORE_KEYS.start] = event.date;
        if (event.endDate && event.endDate > addDays(event.date, 1)) {
            fm[CORE_KEYS.end] = addDays(event.endDate, -1);
        } else {
            delete fm[CORE_KEYS.end];
        }
    } else {
        fm[CORE_KEYS.start] = `${event.date}T${event.startTime}`;
        if (event.endTime) {
            fm[CORE_KEYS.end] = `${event.endDate || event.date}T${
                event.endTime
            }`;
        } else {
            delete fm[CORE_KEYS.end];
        }
    }

    for (const field of fields) {
        const value = meta[field.key];
        if (isEmpty(value) || (field.type === "checkbox" && value === false)) {
            delete fm[field.key];
        } else {
            fm[field.key] = value;
        }
    }
}

export default class ProjectCalendar extends EditableCalendar {
    app: ObsidianInterface;
    private root: string;
    private getSettings: () => EventNoteSettings;

    constructor(
        app: ObsidianInterface,
        color: string,
        directory: string,
        getSettings: () => EventNoteSettings
    ) {
        super(color);
        this.app = app;
        this.root = directory.replace(/\/+$/, "");
        this.getSettings = getSettings;
    }

    get type(): "project" {
        return "project";
    }
    get identifier(): string {
        return this.root;
    }
    get name(): string {
        return this.root;
    }
    get directory(): string {
        return this.root;
    }

    private get folderName(): string {
        return this.getSettings().folderName;
    }

    /** All projects (folders with a note of the same name) in the root. */
    getProjects(): Project[] {
        const root = this.app.getAbstractFileByPath(this.root);
        if (!(root instanceof TFolder)) {
            return [];
        }
        return root.children
            .flatMap((child): Project[] => {
                if (!(child instanceof TFolder)) {
                    return [];
                }
                const note = child.children.find(
                    (f): f is TFile =>
                        f instanceof TFile && f.name === `${child.name}.md`
                );
                return note
                    ? [{ name: child.name, folderPath: child.path, note }]
                    : [];
            })
            .sort((a, b) => a.name.localeCompare(b.name));
    }

    /** The project a project link (e.g. "[[Projekt X]]") points to. */
    findProject(link: unknown, sourcePath = ""): Project | null {
        const target = linkTarget(link);
        if (!target) {
            return null;
        }
        const note = this.app.resolveLink(target, sourcePath);
        if (!note) {
            return null;
        }
        return this.getProjects().find((p) => p.note === note) || null;
    }

    /** The link value to store for a project in an event note. */
    projectLink(project: Project, eventPath: string): string {
        return `[[${this.app.linkText(project.note, eventPath)}]]`;
    }

    /**
     * Name of the project folder if the path is an event note of this
     * calendar: <root>/<project>/<folderName>/<note>.md
     */
    private projectFolderOf(path: string): string | null {
        if (!path.startsWith(this.root + "/") || !path.endsWith(".md")) {
            return null;
        }
        const parts = path.slice(this.root.length + 1).split("/");
        if (parts.length !== 3 || parts[1] !== this.folderName) {
            return null;
        }
        return `${this.root}/${parts[0]}`;
    }

    containsPath(path: string): boolean {
        return this.projectFolderOf(path) !== null;
    }

    async getEventsInFile(file: TFile): Promise<EditableEventResponse[]> {
        if (!this.containsPath(file.path)) {
            return [];
        }
        const fm = this.app.getMetadata(file)?.frontmatter;
        if (!fm) {
            return [];
        }
        const event = eventFromFrontmatter(
            fm,
            file.basename,
            this.getSettings()
        );
        return event ? [[event, { file, lineNumber: undefined }]] : [];
    }

    async getEvents(): Promise<EditableEventResponse[]> {
        const results: EditableEventResponse[] = [];
        for (const project of this.getProjects()) {
            const folder = this.app.getAbstractFileByPath(
                `${project.folderPath}/${this.folderName}`
            );
            if (!(folder instanceof TFolder)) {
                continue;
            }
            for (const file of folder.children) {
                if (file instanceof TFile && file.extension === "md") {
                    results.push(...(await this.getEventsInFile(file)));
                }
            }
        }
        return results;
    }

    /** Target path of an event note, based on its project. */
    private pathFor(event: OFCEvent, currentPath = ""): string {
        const project = this.findProject(
            event.meta?.[CORE_KEYS.project],
            currentPath
        );
        if (!project) {
            throw new Error(
                `Bitte ein Projekt aus „${this.root}“ auswählen. Termine ohne Projekt gehören in einen normalen Ordner-Kalender.`
            );
        }
        return `${project.folderPath}/${this.folderName}/${filenameForEvent(
            event,
            this.getSettings().filenameDateFormat
        )}`;
    }

    private async writeFrontmatter(file: TFile, event: OFCEvent) {
        const { fields, eventTag } = this.getSettings();
        await this.app.processFrontMatter(file, (fm) => {
            writeEventToProjectFrontmatter(fm, event, fields);
            addTagToFrontmatter(fm, eventTag);
        });
    }

    async createEvent(event: OFCEvent): Promise<EventLocation> {
        const path = this.pathFor(event);
        if (this.app.getAbstractFileByPath(path)) {
            throw new Error(`Es gibt bereits einen Termin unter ${path}.`);
        }
        await this.app.ensureFolder(path.slice(0, path.lastIndexOf("/")));
        const file = await this.app.create(path, "");
        await this.writeFrontmatter(file, event);
        return { file, lineNumber: undefined };
    }

    private getFile(path: string): TFile {
        const file = this.app.getFileByPath(path);
        if (!file) {
            throw new Error(`Datei ${path} wurde nicht gefunden.`);
        }
        return file;
    }

    private async moveFile(file: TFile, newPath: string) {
        if (file.path === newPath) {
            return;
        }
        if (this.app.getAbstractFileByPath(newPath)) {
            throw new Error(`Es gibt bereits einen Termin unter ${newPath}.`);
        }
        await this.app.ensureFolder(newPath.slice(0, newPath.lastIndexOf("/")));
        await this.app.rename(file, newPath);
    }

    async modifyEvent(
        location: EventPathLocation,
        event: OFCEvent,
        updateCacheWithLocation: (loc: EventLocation) => void
    ): Promise<void> {
        const file = this.getFile(location.path);
        const newPath = this.pathFor(event, file.path);
        updateCacheWithLocation({
            file: { path: newPath },
            lineNumber: undefined,
        });
        await this.moveFile(file, newPath);
        await this.writeFrontmatter(file, event);
    }

    /**
     * Move an event note into another project calendar (e.g. from
     * "Projekte" to "Befunde"). The new project is taken from the event.
     */
    async move(
        location: EventPathLocation,
        toCalendar: ProjectCalendar,
        event: OFCEvent,
        updateCacheWithLocation: (loc: EventLocation) => void
    ): Promise<void> {
        const file = this.getFile(location.path);
        const newPath = toCalendar.pathFor(event, file.path);
        updateCacheWithLocation({
            file: { path: newPath },
            lineNumber: undefined,
        });
        await this.moveFile(file, newPath);
    }

    async deleteEvent({ path }: EventPathLocation): Promise<void> {
        await this.app.delete(this.getFile(path));
    }
}
