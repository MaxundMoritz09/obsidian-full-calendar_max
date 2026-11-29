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
    /** "select": the options to choose from. */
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

export const RESERVED_KEYS: string[] = Object.values(CORE_KEYS);

export const DEFAULT_EVENT_NOTE_SETTINGS: EventNoteSettings = {
    folderName: "Termine",
    defaultDurationMinutes: 60,
    fields: [
        {
            key: "terminart",
            label: "Terminart",
            type: "select",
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
        if (!fields.some((f) => f.key === builtin.key)) {
            fields.push({ ...builtin });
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
        fields,
    };
}
