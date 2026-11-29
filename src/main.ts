import { normalizePath, Notice, Plugin, TFile } from "obsidian";

const ORIGINAL_PLUGIN_ID = "obsidian-full-calendar";
import {
    CalendarView,
    FULL_CALENDAR_SIDEBAR_VIEW_TYPE,
    FULL_CALENDAR_VIEW_TYPE,
} from "./ui/view";
import { renderCalendar } from "./ui/calendar";
import { toEventInput } from "./ui/interop";
import {
    DEFAULT_SETTINGS,
    FullCalendarSettings,
    FullCalendarSettingTab,
} from "./ui/settings";
import { PLUGIN_SLUG } from "./types";
import EventCache from "./core/EventCache";
import { ObsidianIO } from "./ObsidianAdapter";
import { launchCreateModal } from "./ui/event_modal";
import FullNoteCalendar from "./calendars/FullNoteCalendar";
import ProjectCalendar from "./calendars/ProjectCalendar";
import { normalizeEventNoteSettings } from "./types/event_notes";
import DailyNoteCalendar from "./calendars/DailyNoteCalendar";
import { DailyNotes } from "./calendars/dailyNotes";
import ICSCalendar from "./calendars/ICSCalendar";
import CalDAVCalendar from "./calendars/CalDAVCalendar";

export default class FullCalendarPlugin extends Plugin {
    settings: FullCalendarSettings = DEFAULT_SETTINGS;
    cache: EventCache = new EventCache({
        local: (info) =>
            info.type === "local"
                ? new FullNoteCalendar(
                      new ObsidianIO(this.app),
                      info.color,
                      info.directory,
                      () => this.settings.eventNotes.filenameDateFormat
                  )
                : null,
        project: (info) =>
            info.type === "project"
                ? new ProjectCalendar(
                      new ObsidianIO(this.app),
                      info.color,
                      info.directory,
                      () => this.settings.eventNotes
                  )
                : null,
        dailynote: (info) =>
            info.type === "dailynote"
                ? new DailyNoteCalendar(
                      new ObsidianIO(this.app),
                      new DailyNotes(this.app),
                      info.color,
                      info.heading
                  )
                : null,
        ical: (info) =>
            info.type === "ical" ? new ICSCalendar(info.color, info.url) : null,
        caldav: (info) =>
            info.type === "caldav"
                ? new CalDAVCalendar(
                      info.color,
                      info.name,
                      {
                          type: "basic",
                          username: info.username,
                          password: info.password,
                      },
                      info.url,
                      info.homeUrl
                  )
                : null,
        FOR_TEST_ONLY: () => null,
    });

    renderCalendar = renderCalendar;
    processFrontmatter = toEventInput;

    async activateView() {
        const { workspace } = this.app;
        // Main and sidebar views use separate view types, so filtering by type
        // is enough. Do not inspect `leaf.view` here: since Obsidian 1.7 leaves
        // can be deferred and their view is not a CalendarView until loaded.
        const existing = workspace.getLeavesOfType(FULL_CALENDAR_VIEW_TYPE);
        if (existing.length === 0) {
            const leaf = workspace.getLeaf("tab");
            await leaf.setViewState({
                type: FULL_CALENDAR_VIEW_TYPE,
                active: true,
            });
            await workspace.revealLeaf(leaf);
            return;
        }
        for (const leaf of existing) {
            if (leaf.view instanceof CalendarView) {
                await leaf.view.onOpen();
            }
        }
        await workspace.revealLeaf(existing[0]);
    }
    async onload() {
        await this.loadSettings();

        this.cache.reset(this.settings.calendarSources);

        this.registerEvent(
            this.app.metadataCache.on("changed", (file) => {
                this.cache.fileUpdated(file);
            })
        );

        this.registerEvent(
            this.app.vault.on("rename", (file, oldPath) => {
                if (file instanceof TFile) {
                    console.debug("FILE RENAMED", file.path);
                    this.cache.deleteEventsAtPath(oldPath);
                }
            })
        );

        this.registerEvent(
            this.app.vault.on("delete", (file) => {
                if (file instanceof TFile) {
                    console.debug("FILE DELETED", file.path);
                    this.cache.deleteEventsAtPath(file.path);
                }
            })
        );

        this.registerView(
            FULL_CALENDAR_VIEW_TYPE,
            (leaf) => new CalendarView(leaf, this, false)
        );

        this.registerView(
            FULL_CALENDAR_SIDEBAR_VIEW_TYPE,
            (leaf) => new CalendarView(leaf, this, true)
        );

        this.addRibbonIcon(
            "calendar-days",
            "Open Full Calendar Max",
            async (_: MouseEvent) => {
                await this.activateView();
            }
        );

        this.addSettingTab(new FullCalendarSettingTab(this.app, this));

        this.addCommand({
            id: "full-calendar-new-event",
            name: "New Event",
            callback: () => {
                launchCreateModal(this, {});
            },
        });

        this.addCommand({
            id: "full-calendar-reset",
            name: "Reset Event Cache",
            callback: () => {
                this.cache.reset(this.settings.calendarSources);
                this.app.workspace.detachLeavesOfType(FULL_CALENDAR_VIEW_TYPE);
                this.app.workspace.detachLeavesOfType(
                    FULL_CALENDAR_SIDEBAR_VIEW_TYPE
                );
                new Notice("Full Calendar Max has been reset.");
            },
        });

        this.addCommand({
            id: "full-calendar-revalidate",
            name: "Revalidate remote calendars",
            callback: () => {
                this.cache.revalidateRemoteCalendars(true);
            },
        });

        this.addCommand({
            id: "full-calendar-open",
            name: "Open Calendar",
            callback: () => {
                this.activateView();
            },
        });

        this.addCommand({
            id: "full-calendar-open-sidebar",
            name: "Open in sidebar",
            callback: async () => {
                const { workspace } = this.app;
                const existing = workspace.getLeavesOfType(
                    FULL_CALENDAR_SIDEBAR_VIEW_TYPE
                );
                if (existing.length) {
                    await workspace.revealLeaf(existing[0]);
                    return;
                }
                const leaf = workspace.getRightLeaf(false);
                if (!leaf) {
                    new Notice("Could not open the right sidebar.");
                    return;
                }
                await leaf.setViewState({
                    type: FULL_CALENDAR_SIDEBAR_VIEW_TYPE,
                });
                await workspace.revealLeaf(leaf);
            },
        });

        this.registerHoverLinkSource(PLUGIN_SLUG, {
            display: "Full Calendar Max",
            defaultMod: true,
        });
    }

    onunload() {
        // Leaves are intentionally not detached here. Obsidian restores open
        // views on its own, and detaching them on unload would reset the
        // user's layout every time the plugin is updated or reloaded.
    }

    async loadSettings() {
        let data = await this.loadData();
        if (data === null) {
            data = await this.importSettingsFromOriginalPlugin();
        }
        this.settings = Object.assign({}, DEFAULT_SETTINGS, data);
        this.settings.eventNotes = normalizeEventNoteSettings(
            this.settings.eventNotes
        );
    }

    /**
     * On first start (no own settings yet), copy the settings of the original
     * Full Calendar plugin if it is or was installed in this vault, so both
     * plugins can be used side by side without setting everything up again.
     */
    private async importSettingsFromOriginalPlugin(): Promise<unknown> {
        const path = normalizePath(
            `${this.app.vault.configDir}/plugins/${ORIGINAL_PLUGIN_ID}/data.json`
        );
        try {
            const adapter = this.app.vault.adapter;
            if (!(await adapter.exists(path))) {
                return null;
            }
            const data = JSON.parse(await adapter.read(path));
            await this.saveData(data);
            new Notice(
                "Full Calendar Max: settings were imported from the Full Calendar plugin."
            );
            return data;
        } catch (e) {
            console.warn("Could not import Full Calendar settings.", e);
            return null;
        }
    }

    async saveSettings() {
        new Notice("Resetting the event cache with new settings...");
        await this.saveData(this.settings);
        this.cache.reset(this.settings.calendarSources);
        await this.cache.populate();
        this.cache.resync();
    }
}
