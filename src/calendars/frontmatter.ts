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
