/**
 * Settings for event notes in project folder calendars.
 */

export type FieldType =
    | "text"
    | "number"
    | "checkbox"
    | "date"
    | "datetime"
    | "list"
    | "select"
    | "link";

export const FIELD_TYPE_LABELS: Record<FieldType, string> = {
    text: "Text",
    number: "Zahl",
    checkbox: "Ja/Nein",
    date: "Datum",
    datetime: "Datum & Uhrzeit",
    list: "Liste",
    select: "Auswahl",
    link: "Notiz-Link",
};

export interface FieldDefinition {
    /** Property name in the note's frontmatter. */
    key: string;
    /** Label shown in the event form. */
    label: string;
    type: FieldType;
    /** Shown in the event form. */
    visible: boolean;
    /** Must be filled in the event form. */
    required: boolean;
    /** Built-in fields cannot be deleted and keep their property name. */
    builtin?: boolean;
    /** "select": the options to choose from. "list": suggested entries. */
    options?: string[];
    /** "link": folder whose notes are suggested. "" = whole vault. */
    folder?: string;
    /** "link": allow several notes. */
    multiple?: boolean;
}

export interface EventNoteSettings {
    /** Name of the subfolder inside a project folder that holds event notes. */
    folderName: string;
    /** Default duration of a new event, in minutes. */
    defaultDurationMinutes: number;
    /** Date at the start of note file names, with tokens DD, MM and YYYY. */
    filenameDateFormat: string;
    /** Tag added to every event note (without #). Empty: no tag. */
    eventTag: string;
    /** Additional properties of an event note, in form order. */
    fields: FieldDefinition[];
}

/** Property names the project calendar itself depends on. */
export const CORE_KEYS = {
    title: "titel",
    project: "projekt",
    start: "start",
    end: "ende",
} as const;

export const RESERVED_KEYS: string[] = [...Object.values(CORE_KEYS), "tags"];

export const DEFAULT_EVENT_NOTE_SETTINGS: EventNoteSettings = {
    folderName: "Termine",
    defaultDurationMinutes: 60,
    filenameDateFormat: "DD-MM-YYYY",
    eventTag: "Termin",
    fields: [
        {
            key: "terminart",
            label: "Terminart",
            type: "list",
            visible: true,
            required: false,
            builtin: true,
            options: ["Baubesprechung", "Besichtigung", "Abnahme"],
        },
        {
            key: "strasse",
            label: "Straße",
            type: "text",
            visible: true,
            required: false,
            builtin: true,
        },
        {
            key: "plz",
            label: "PLZ",
            type: "text",
            visible: true,
            required: false,
            builtin: true,
        },
        {
            key: "teilnehmer",
            label: "Teilnehmer",
            type: "link",
            visible: true,
            required: false,
            builtin: true,
            folder: "Kontakte",
            multiple: true,
        },
    ],
};

/**
 * Merge stored settings with the defaults, so built-in fields added in a
 * later version show up and broken entries are dropped.
 */
export function normalizeEventNoteSettings(
    stored: Partial<EventNoteSettings> | undefined
): EventNoteSettings {
    const defaults = DEFAULT_EVENT_NOTE_SETTINGS;
    const fields = Array.isArray(stored?.fields)
        ? stored!.fields.filter(
              (f): f is FieldDefinition =>
                  !!f &&
                  typeof f.key === "string" &&
                  f.key.trim() !== "" &&
                  !RESERVED_KEYS.includes(f.key) &&
                  f.type in FIELD_TYPE_LABELS
          )
        : [];
    for (const builtin of defaults.fields) {
        const stored = fields.find((f) => f.key === builtin.key);
        if (!stored) {
            fields.push({ ...builtin });
        } else if (stored.builtin && stored.type !== builtin.type) {
            // The type of a built-in field is fixed (e.g. terminart changed
            // from a single choice to a list). Keep label and options.
            stored.type = builtin.type;
        }
    }
    const minutes = Number(stored?.defaultDurationMinutes);
    return {
        folderName:
            (typeof stored?.folderName === "string" &&
                stored.folderName.trim()) ||
            defaults.folderName,
        defaultDurationMinutes:
            Number.isFinite(minutes) && minutes > 0
                ? minutes
                : defaults.defaultDurationMinutes,
        filenameDateFormat: isValidDateFormat(stored?.filenameDateFormat)
            ? stored!.filenameDateFormat!
            : defaults.filenameDateFormat,
        eventTag:
            typeof stored?.eventTag === "string"
                ? stored.eventTag.trim().replace(/^#/, "")
                : defaults.eventTag,
        fields,
    };
}

const KEY_PATTERN = /^[\p{L}\p{N}_-]+$/u;

/** Suggest a property name from a label: "Ort der Begehung" -> "ort_der_begehung". */
export function keyFromLabel(label: string): string {
    return label
        .trim()
        .toLowerCase()
        .replace(/ä/g, "ae")
        .replace(/ö/g, "oe")
        .replace(/ü/g, "ue")
        .replace(/ß/g, "ss")
        .replace(/[^a-z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
}

export function validateNewKey(
    key: string,
    fields: FieldDefinition[]
): string | null {
    if (!key) {
        return "Bitte einen Eigenschaftsnamen angeben.";
    }
    if (!KEY_PATTERN.test(key)) {
        return "Der Eigenschaftsname darf nur Buchstaben, Ziffern, _ und - enthalten.";
    }
    if (RESERVED_KEYS.includes(key)) {
        return `„${key}“ ist für den Kalender reserviert.`;
    }
    if (fields.some((f) => f.key === key)) {
        return `Ein Feld mit dem Namen „${key}“ gibt es schon.`;
    }
    return null;
}

const ILLEGAL_IN_FILENAME = /[\\/:*?"<>|]/;

/** A file name date format needs DD, MM and YYYY and no illegal characters. */
export function isValidDateFormat(format: unknown): format is string {
    return (
        typeof format === "string" &&
        ["DD", "MM", "YYYY"].every((t) => format.includes(t)) &&
        !ILLEGAL_IN_FILENAME.test(format)
    );
}

/** Format an ISO date (YYYY-MM-DD) with the tokens DD, MM and YYYY. */
export function formatIsoDate(isoDate: string, format: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
    if (!m || !isValidDateFormat(format)) {
        return isoDate;
    }
    const [, year, month, day] = m;
    return format.replace("YYYY", year).replace("MM", month).replace("DD", day);
}
