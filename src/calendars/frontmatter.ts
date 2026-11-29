import { OFCEvent } from "../types";

/**
 * All frontmatter keys Full Calendar uses to describe an event in a note.
 * Keys that are not part of the new event are removed, so switching an
 * event from timed to all-day (or from single to recurring) does not leave
 * stale fields behind. Any other property in the note is left untouched.
 */
const EVENT_KEYS = [
    "title",
    "id",
    "type",
    "allDay",
    "startTime",
    "endTime",
    "date",
    "endDate",
    "completed",
    "daysOfWeek",
    "startRecur",
    "endRecur",
    "startDate",
    "rrule",
    "skipDates",
] as const;

/**
 * Write an event into a frontmatter object as passed to
 * `FileManager.processFrontMatter`. Obsidian takes care of serializing and
 * quoting the YAML.
 */
export function writeEventToFrontmatter(
    frontmatter: Record<string, unknown>,
    event: OFCEvent
): void {
    const fields: Record<string, unknown> = { ...event };
    // Calendar-specific extra data is never written as a nested object.
    delete fields.meta;
    for (const key of EVENT_KEYS) {
        if (fields[key] === undefined) {
            delete frontmatter[key];
        }
    }
    for (const [key, value] of Object.entries(fields)) {
        if (value !== undefined) {
            frontmatter[key] = value;
        }
    }
}

/**
 * Add a tag to the `tags` property of a note. Existing tags are kept, a tag
 * that is already there (with or without #, any case) is not added twice.
 * An empty tag does nothing.
 */
export function addTagToFrontmatter(
    frontmatter: Record<string, unknown>,
    tag: string | undefined
): void {
    const clean = (tag || "").trim().replace(/^#/, "");
    if (!clean) {
        return;
    }
    const raw = frontmatter.tags;
    const tags: string[] = Array.isArray(raw)
        ? raw.filter((t): t is string => typeof t === "string")
        : typeof raw === "string" && raw.trim()
        ? raw.split(/[,\s]+/).filter((t) => t)
        : [];
    const normalized = (t: string) => t.replace(/^#/, "").toLowerCase();
    if (!tags.some((t) => normalized(t) === clean.toLowerCase())) {
        tags.push(clean);
    }
    frontmatter.tags = tags;
}
