import { normalizePath, Notice, TFile, TFolder, Vault } from "obsidian";
import * as React from "react";
import { EditableCalendar } from "src/calendars/EditableCalendar";
import FullCalendarPlugin from "src/main";
import { OFCEvent } from "src/types";
import { openFileForEvent } from "./actions";
import { EditEvent } from "./components/EditEvent";
import ReactModal from "./ReactModal";
import ProjectCalendar from "src/calendars/ProjectCalendar";
import { LinkOption } from "./components/ProjectEventFields";
import { CORE_KEYS } from "src/types/event_notes";

function editableCalendars(plugin: FullCalendarPlugin) {
    return [...plugin.cache.calendars.entries()]
        .filter(([_, cal]) => cal instanceof EditableCalendar)
        .map(([id, cal]) => ({
            id,
            type: cal.type,
            name: cal.name,
            label: cal.label,
            projects:
                cal instanceof ProjectCalendar
                    ? cal.getProjects().map((p) => ({
                          name: p.name,
                          path: p.folderPath,
                          link: cal.projectLink(p, ""),
                      }))
                    : undefined,
        }));
}

/** Suggestions for the link fields of event notes, by field key. */
function linkOptions(plugin: FullCalendarPlugin): Record<string, LinkOption[]> {
    const { vault, metadataCache } = plugin.app;
    const result: Record<string, LinkOption[]> = {};
    for (const field of plugin.settings.eventNotes.fields) {
        if (field.type !== "link" || !field.visible) {
            continue;
        }
        const folder = field.folder
            ? vault.getAbstractFileByPath(normalizePath(field.folder))
            : vault.getRoot();
        const files: TFile[] = [];
        if (folder instanceof TFolder) {
            Vault.recurseChildren(folder, (f) => {
                if (f instanceof TFile && f.extension === "md") {
                    files.push(f);
                }
            });
        }
        result[field.key] = files
            .map((f) => ({
                name: f.basename,
                link: `[[${metadataCache.fileToLinktext(f, "", true)}]]`,
            }))
            .sort((a, b) => a.name.localeCompare(b.name));
    }
    return result;
}

function projectFormProps(plugin: FullCalendarPlugin) {
    const { fields, defaultDurationMinutes } = plugin.settings.eventNotes;
    return {
        eventFields: fields,
        linkOptions: linkOptions(plugin),
        defaultDurationMinutes,
    };
}

export function launchCreateModal(
    plugin: FullCalendarPlugin,
    partialEvent: Partial<OFCEvent>
) {
    const calendars = editableCalendars(plugin);
    new ReactModal(plugin.app, async (closeModal) =>
        React.createElement(EditEvent, {
            initialEvent: partialEvent,
            calendars,
            // Prefer a project calendar for new events.
            defaultCalendarIndex: Math.max(
                0,
                calendars.findIndex((c) => c.type === "project")
            ),
            ...projectFormProps(plugin),
            submit: async (data, calendarIndex) => {
                const calendarId = calendars[calendarIndex].id;
                try {
                    await plugin.cache.addEvent(calendarId, data);
                } catch (e) {
                    if (e instanceof Error) {
                        new Notice("Error when creating event: " + e.message);
                        console.error(e);
                    }
                }
                closeModal();
            },
        })
    ).open();
}

export function launchEditModal(plugin: FullCalendarPlugin, eventId: string) {
    const eventToEdit = plugin.cache.getEventById(eventId);
    if (!eventToEdit) {
        throw new Error("Cannot edit event that doesn't exist.");
    }
    const { calendar, location } =
        plugin.cache.getInfoForEditableEvent(eventId);
    const calId = calendar.id;
    const calendars = editableCalendars(plugin);
    const calIdx = calendars.findIndex(({ id }) => id === calId);
    const initialProjectPath =
        calendar instanceof ProjectCalendar
            ? calendar.findProject(
                  eventToEdit.meta?.[CORE_KEYS.project],
                  location.path
              )?.folderPath
            : undefined;

    new ReactModal(plugin.app, async (closeModal) =>
        React.createElement(EditEvent, {
            initialEvent: eventToEdit,
            calendars,
            defaultCalendarIndex: calIdx,
            initialProjectPath,
            ...projectFormProps(plugin),
            submit: async (data, calendarIndex) => {
                try {
                    if (calendarIndex !== calIdx) {
                        await plugin.cache.moveEventToCalendar(
                            eventId,
                            calendars[calendarIndex].id,
                            data
                        );
                    }
                    await plugin.cache.updateEventWithId(eventId, data);
                } catch (e) {
                    if (e instanceof Error) {
                        new Notice("Error when updating event: " + e.message);
                        console.error(e);
                    }
                }
                closeModal();
            },
            open: async () => {
                openFileForEvent(plugin.cache, plugin.app, eventId);
            },
            deleteEvent: async () => {
                try {
                    await plugin.cache.deleteEvent(eventId);
                    closeModal();
                } catch (e) {
                    if (e instanceof Error) {
                        new Notice("Error when deleting event: " + e.message);
                        console.error(e);
                    }
                }
            },
        })
    ).open();
}
