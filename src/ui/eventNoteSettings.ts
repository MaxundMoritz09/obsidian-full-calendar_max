/**
 * Settings section "Terminnotizen": folder name, default duration and the
 * fields of event notes in project calendars.
 */
import {
    AbstractInputSuggest,
    App,
    debounce,
    Notice,
    Setting,
    TFolder,
} from "obsidian";
import type FullCalendarPlugin from "../main";
import {
    FIELD_TYPE_LABELS,
    FieldDefinition,
    FieldType,
    keyFromLabel,
    validateNewKey,
    isValidDateFormat,
} from "../types/event_notes";

/** Suggests vault folders while typing into a text field. */
export class FolderSuggest extends AbstractInputSuggest<TFolder> {
    private input: HTMLInputElement;
    private onPick: (path: string) => void;

    constructor(
        app: App,
        input: HTMLInputElement,
        onPick: (path: string) => void
    ) {
        super(app, input);
        this.input = input;
        this.onPick = onPick;
    }

    getSuggestions(query: string): TFolder[] {
        const q = query.toLowerCase();
        return this.app.vault
            .getAllFolders(false)
            .filter((f) => f.path.toLowerCase().includes(q))
            .sort((a, b) => a.path.localeCompare(b.path))
            .slice(0, 50);
    }

    renderSuggestion(folder: TFolder, el: HTMLElement): void {
        el.setText(folder.path);
    }

    selectSuggestion(folder: TFolder): void {
        this.input.value = folder.path;
        this.onPick(folder.path);
        this.close();
    }
}

export function renderEventNoteSettings(
    containerEl: HTMLElement,
    plugin: FullCalendarPlugin,
    redraw: () => void
) {
    const settings = plugin.settings.eventNotes;
    // Saving the field list does not need to reload all events.
    const save = () => plugin.saveData(plugin.settings);
    const saveDebounced = debounce(save, 500, true);

    new Setting(containerEl)
        .setName("Terminnotizen in Projektordnern")
        .setDesc(
            "Gilt für alle Kalender vom Typ „Projektordner“. Grundfelder: titel, projekt, start, ende."
        )
        .setHeading();

    new Setting(containerEl)
        .setName("Name des Terminordners")
        .setDesc(
            "Unterordner im Projektordner, in dem Terminnotizen liegen. Wird bei Bedarf angelegt."
        )
        .addText((text) => {
            text.setValue(settings.folderName);
            text.inputEl.addEventListener("change", async () => {
                const value = text.getValue().trim();
                if (!value || value.includes("/")) {
                    new Notice("Bitte einen Ordnernamen ohne / angeben.");
                    text.setValue(settings.folderName);
                    return;
                }
                settings.folderName = value;
                // Other notes belong to the calendars now: reload everything.
                await plugin.saveSettings();
            });
        });

    new Setting(containerEl)
        .setName("Datum im Dateinamen")
        .setDesc(
            "Format des Datums am Anfang neuer Terminnotizen, mit DD (Tag), MM (Monat) und YYYY (Jahr). Gilt für Projektordner- und Full-note-Kalender. Bestehende Notizen werden beim nächsten Bearbeiten umbenannt."
        )
        .addText((text) => {
            text.setPlaceholder("DD-MM-YYYY");
            text.setValue(settings.filenameDateFormat);
            text.inputEl.addEventListener("change", async () => {
                const value = text.getValue().trim();
                if (!isValidDateFormat(value)) {
                    new Notice(
                        'Bitte ein Format mit DD, MM und YYYY angeben, ohne / : * ? " < > |'
                    );
                    text.setValue(settings.filenameDateFormat);
                    return;
                }
                settings.filenameDateFormat = value;
                await plugin.saveSettings();
            });
        });

    new Setting(containerEl)
        .setName("Tag für Termine")
        .setDesc(
            "Wird jeder neuen oder bearbeiteten Terminnotiz in die Eigenschaft tags geschrieben (ohne #). Leer lassen, um keinen Tag zu setzen."
        )
        .addText((text) => {
            text.setPlaceholder("Termin");
            text.setValue(settings.eventTag);
            text.inputEl.addEventListener("change", async () => {
                const value = text.getValue().trim().replace(/^#/, "");
                if (/[\s,]/.test(value)) {
                    new Notice(
                        "Ein Tag darf keine Leerzeichen oder Kommas enthalten."
                    );
                    text.setValue(settings.eventTag);
                    return;
                }
                settings.eventTag = value;
                text.setValue(value);
                await save();
            });
        });

    new Setting(containerEl)
        .setName("Standarddauer")
        .setDesc("Dauer neuer Termine in Minuten.")
        .addText((text) => {
            text.inputEl.type = "number";
            text.inputEl.min = "5";
            text.setValue(String(settings.defaultDurationMinutes));
            text.onChange((value) => {
                const minutes = Number(value);
                if (Number.isFinite(minutes) && minutes > 0) {
                    settings.defaultDurationMinutes = minutes;
                    saveDebounced();
                }
            });
        });

    new Setting(containerEl)
        .setName("Felder der Terminmaske")
        .setDesc(
            "Bezeichnungen kannst du jederzeit ändern. Der Eigenschaftsname bleibt fest, damit bestehende Termine ihre Werte behalten."
        )
        .setHeading();

    settings.fields.forEach((field, index) => {
        renderField(
            containerEl,
            plugin,
            field,
            index,
            save,
            saveDebounced,
            redraw
        );
    });

    renderAddField(containerEl, plugin, save, redraw);
}

function renderField(
    containerEl: HTMLElement,
    plugin: FullCalendarPlugin,
    field: FieldDefinition,
    index: number,
    save: () => Promise<void>,
    saveDebounced: () => void,
    redraw: () => void
) {
    const fields = plugin.settings.eventNotes.fields;
    const wrapper = containerEl.createDiv({ cls: "ofc-field-setting" });

    const row = new Setting(wrapper)
        .setName(field.label)
        .setDesc(
            `Eigenschaft „${field.key}“ · ${FIELD_TYPE_LABELS[field.type]}${
                field.builtin ? " · Standardfeld" : ""
            }`
        )
        .addText((text) =>
            text
                .setPlaceholder("Bezeichnung")
                .setValue(field.label)
                .onChange((value) => {
                    field.label = value.trim() || field.key;
                    row.setName(field.label);
                    saveDebounced();
                })
        )
        .addToggle((toggle) =>
            toggle
                .setTooltip("In der Maske anzeigen")
                .setValue(field.visible)
                .onChange(async (value) => {
                    field.visible = value;
                    await save();
                })
        )
        .addToggle((toggle) =>
            toggle
                .setTooltip("Pflichtfeld")
                .setValue(field.required)
                .setDisabled(field.type === "checkbox")
                .onChange(async (value) => {
                    field.required = value;
                    await save();
                })
        )
        .addExtraButton((b) =>
            b
                .setIcon("arrow-up")
                .setTooltip("Nach oben")
                .setDisabled(index === 0)
                .onClick(async () => {
                    fields.splice(index - 1, 0, ...fields.splice(index, 1));
                    await save();
                    redraw();
                })
        )
        .addExtraButton((b) =>
            b
                .setIcon("arrow-down")
                .setTooltip("Nach unten")
                .setDisabled(index === fields.length - 1)
                .onClick(async () => {
                    fields.splice(index + 1, 0, ...fields.splice(index, 1));
                    await save();
                    redraw();
                })
        );
    if (!field.builtin) {
        row.addExtraButton((b) =>
            b
                .setIcon("trash")
                .setTooltip(
                    "Feld entfernen (Werte in bestehenden Notizen bleiben erhalten)"
                )
                .onClick(async () => {
                    fields.splice(index, 1);
                    await save();
                    redraw();
                })
        );
    }

    if (field.type === "select" || field.type === "list") {
        new Setting(wrapper)
            .setName(field.type === "select" ? "Auswahlwerte" : "Vorschläge")
            .setDesc(
                field.type === "select"
                    ? "Ein Wert pro Zeile, in dieser Reihenfolge."
                    : "Ein Wert pro Zeile. Werden im Formular vorgeschlagen, eigene Einträge sind trotzdem möglich."
            )
            .setClass("ofc-field-detail")
            .addTextArea((area) => {
                area.inputEl.rows = Math.max(
                    3,
                    (field.options?.length || 0) + 1
                );
                area.setValue((field.options || []).join("\n")).onChange(
                    (value) => {
                        field.options = value
                            .split("\n")
                            .map((v) => v.trim())
                            .filter((v, i, all) => v && all.indexOf(v) === i);
                        saveDebounced();
                    }
                );
            });
    }

    if (field.type === "link") {
        new Setting(wrapper)
            .setName("Vorschläge aus Ordner")
            .setDesc("Leer lassen für alle Notizen im Vault.")
            .setClass("ofc-field-detail")
            .addText((text) => {
                text.setPlaceholder("z. B. Kontakte").setValue(
                    field.folder || ""
                );
                const update = (path: string) => {
                    field.folder = path.trim();
                    saveDebounced();
                };
                text.onChange(update);
                new FolderSuggest(plugin.app, text.inputEl, update);
            })
            .addToggle((toggle) =>
                toggle
                    .setTooltip("Mehrere Notizen erlauben")
                    .setValue(!!field.multiple)
                    .onChange(async (value) => {
                        field.multiple = value;
                        await save();
                    })
            );
    }
}

function renderAddField(
    containerEl: HTMLElement,
    plugin: FullCalendarPlugin,
    save: () => Promise<void>,
    redraw: () => void
) {
    let label = "";
    let key = "";
    let keyEdited = false;
    let type: FieldType = "text";
    let keyInput: HTMLInputElement | null = null;

    new Setting(containerEl)
        .setName("Neues Feld")
        .setDesc("Bezeichnung, Eigenschaftsname und Typ.")
        .addText((text) =>
            text.setPlaceholder("Bezeichnung").onChange((value) => {
                label = value;
                if (!keyEdited && keyInput) {
                    key = keyFromLabel(value);
                    keyInput.value = key;
                }
            })
        )
        .addText((text) => {
            keyInput = text.inputEl;
            text.setPlaceholder("eigenschaft").onChange((value) => {
                key = value.trim();
                keyEdited = true;
            });
        })
        .addDropdown((dropdown) => {
            dropdown.addOptions(FIELD_TYPE_LABELS);
            dropdown.setValue(type);
            dropdown.onChange((value) => (type = value as FieldType));
        })
        .addButton((button) =>
            button
                .setButtonText("Hinzufügen")
                .setCta()
                .onClick(async () => {
                    const fields = plugin.settings.eventNotes.fields;
                    const error = validateNewKey(key, fields);
                    if (error) {
                        new Notice(error);
                        return;
                    }
                    fields.push({
                        key,
                        label: label.trim() || key,
                        type,
                        visible: true,
                        required: false,
                        ...(type === "select" || type === "list"
                            ? { options: [] }
                            : {}),
                        ...(type === "link"
                            ? { folder: "", multiple: false }
                            : {}),
                    });
                    await save();
                    redraw();
                })
        );
}
