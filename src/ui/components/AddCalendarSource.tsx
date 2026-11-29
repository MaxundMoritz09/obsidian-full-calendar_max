import * as React from "react";
import { useState } from "react";
import { CalendarInfo } from "../../types";

type ChangeListener = <T extends Partial<CalendarInfo>>(
    fromString: (val: string) => T
) => React.ChangeEventHandler<HTMLInputElement | HTMLSelectElement>;
type SourceWith<T extends Partial<CalendarInfo>, K> = T extends K ? T : never;

interface DirectorySelectProps<T extends Partial<CalendarInfo>> {
    source: T;
    changeListener: ChangeListener;
    directories: string[];
    title?: string;
    description?: string;
}

function DirectorySelect<T extends Partial<CalendarInfo>>({
    source,
    changeListener,
    directories,
    title = "Ordner",
    description = "Ordner, in dem die Termine gespeichert werden",
}: DirectorySelectProps<T>) {
    const dirOptions = [...directories];
    dirOptions.sort();

    let sourceWithDirectory = source as SourceWith<T, { directory: undefined }>;
    return (
        <div className="setting-item">
            <div className="setting-item-info">
                <div className="setting-item-name">{title}</div>
                <div className="setting-item-description">{description}</div>
            </div>
            <div className="setting-item-control">
                <select
                    required
                    value={sourceWithDirectory.directory || ""}
                    onChange={changeListener((x) => ({
                        ...sourceWithDirectory,
                        directory: x,
                    }))}
                >
                    <option value="" disabled hidden>
                        Ordner auswählen
                    </option>
                    {dirOptions.map((o, idx) => (
                        <option key={idx} value={o}>
                            {o}
                        </option>
                    ))}
                </select>
            </div>
        </div>
    );
}

interface BasicProps<T extends Partial<CalendarInfo>> {
    source: T;
    changeListener: ChangeListener;
}

function ColorPicker<T extends Partial<CalendarInfo>>({
    source,
    changeListener,
}: BasicProps<T>) {
    return (
        <div className="setting-item">
            <div className="setting-item-info">
                <div className="setting-item-name">Farbe</div>
                <div className="setting-item-description">
                    Farbe der Termine im Kalender
                </div>
            </div>
            <div className="setting-item-control">
                <input
                    required
                    type="color"
                    value={source.color}
                    style={{ maxWidth: "25%", minWidth: "3rem" }}
                    onChange={changeListener((x) => ({ ...source, color: x }))}
                />
            </div>
        </div>
    );
}

function UrlInput<T extends Partial<CalendarInfo>>({
    source,
    changeListener,
}: BasicProps<T>) {
    let sourceWithUrl = source as SourceWith<T, { url: undefined }>;
    return (
        <div className="setting-item">
            <div className="setting-item-info">
                <div className="setting-item-name">Url</div>
                <div className="setting-item-description">
                    Url of the server
                </div>
            </div>
            <div className="setting-item-control">
                <input
                    required
                    type="text"
                    value={sourceWithUrl.url || ""}
                    onChange={changeListener((x) => ({
                        ...sourceWithUrl,
                        url: x,
                    }))}
                />
            </div>
        </div>
    );
}

function UsernameInput<T extends Partial<CalendarInfo>>({
    source,
    changeListener,
}: BasicProps<T>) {
    let sourceWithUsername = source as SourceWith<T, { username: undefined }>;
    return (
        <div className="setting-item">
            <div className="setting-item-info">
                <div className="setting-item-name">Username</div>
                <div className="setting-item-description">
                    Username for the account
                </div>
            </div>
            <div className="setting-item-control">
                <input
                    required
                    type="text"
                    value={sourceWithUsername.username || ""}
                    onChange={changeListener((x) => ({
                        ...sourceWithUsername,
                        username: x,
                    }))}
                />
            </div>
        </div>
    );
}

function HeadingInput<T extends Partial<CalendarInfo>>({
    source,
    changeListener,
    headings,
}: BasicProps<T> & { headings: string[] }) {
    let sourceWithHeading = source as SourceWith<T, { heading: undefined }>;
    return (
        <div className="setting-item">
            <div className="setting-item-info">
                <div className="setting-item-name">Heading</div>
                <div className="setting-item-description">
                    Heading to store events under in the daily note.
                </div>
            </div>
            <div className="setting-item-control">
                {headings.length > 0 ? (
                    <select
                        required
                        value={sourceWithHeading.heading || ""}
                        onChange={changeListener((x) => ({
                            ...sourceWithHeading,
                            heading: x,
                        }))}
                    >
                        <option value="" disabled hidden>
                            Choose a heading
                        </option>
                        {headings.map((o, idx) => (
                            <option key={idx} value={o}>
                                {o}
                            </option>
                        ))}
                    </select>
                ) : (
                    <input
                        required
                        type="text"
                        value={sourceWithHeading.heading || ""}
                        onChange={changeListener((x) => ({
                            ...sourceWithHeading,
                            heading: x,
                        }))}
                    />
                )}
            </div>
        </div>
    );
}

function PasswordInput<T extends Partial<CalendarInfo>>({
    source,
    changeListener,
}: BasicProps<T>) {
    let sourceWithPassword = source as SourceWith<T, { password: undefined }>;
    return (
        <div className="setting-item">
            <div className="setting-item-info">
                <div className="setting-item-name">Password</div>
                <div className="setting-item-description">
                    Password for the account
                </div>
            </div>
            <div className="setting-item-control">
                <input
                    required
                    type="password"
                    value={sourceWithPassword.password || ""}
                    onChange={changeListener((x) => ({
                        ...sourceWithPassword,
                        password: x,
                    }))}
                />
            </div>
        </div>
    );
}

const TYPE_INFO: Record<string, { title: string; description: string }> = {
    project: {
        title: "Neuer Kalender: Projektordner",
        description:
            "Jedes Projekt ist ein Unterordner mit gleichnamiger Notiz " +
            "(z. B. Projekte/Projekt X/Projekt X.md). Termine werden im " +
            "Unterordner „Termine“ des gewählten Projekts gespeichert.",
    },
    local: {
        title: "Neuer Kalender: Full note (ein Ordner)",
        description:
            "Alle Termine landen direkt in einem Ordner, ohne Projektbezug " +
            "(z. B. Termine). Für Projekttermine stattdessen die Kalenderart " +
            "„Projektordner“ wählen.",
    },
    dailynote: {
        title: "Neuer Kalender: Daily Note",
        description:
            "Termine werden als Aufgaben in der Tagesnotiz gespeichert.",
    },
};

interface AddCalendarProps {
    source: Partial<CalendarInfo>;
    directories: string[];
    headings: string[];
    submit: (source: CalendarInfo) => Promise<void>;
}

export const AddCalendarSource = ({
    source,
    directories,
    headings,
    submit,
}: AddCalendarProps) => {
    const isCalDAV = source.type === "caldav";

    const [setting, setSettingState] = useState(source);
    const [submitting, setSubmitingState] = useState(false);
    const [submitText, setSubmitText] = useState(
        isCalDAV ? "Import Calendars" : "Kalender hinzufügen"
    );

    function makeChangeListener<T extends Partial<CalendarInfo>>(
        fromString: (val: string) => T
    ): React.ChangeEventHandler<HTMLInputElement | HTMLSelectElement> {
        return (e) => setSettingState(fromString(e.target.value));
    }

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (!submitting) {
            setSubmitingState(true);
            setSubmitText(
                isCalDAV ? "Importing Calendars" : "Wird hinzugefügt …"
            );
            await submit(setting as CalendarInfo);
        }
    };

    const typeInfo = TYPE_INFO[source.type || ""];

    return (
        <div className="vertical-tab-content ofc-add-calendar">
            {typeInfo && (
                <div className="ofc-add-calendar-type">
                    <div className="ofc-add-calendar-title">
                        {typeInfo.title}
                    </div>
                    <div className="setting-item-description">
                        {typeInfo.description}
                    </div>
                </div>
            )}
            <form onSubmit={handleSubmit}>
                {!isCalDAV && (
                    <div className="setting-item">
                        <div className="setting-item-info">
                            <div className="setting-item-name">Name</div>
                            <div className="setting-item-description">
                                Wird beim Erstellen von Terminen angezeigt
                                (optional)
                            </div>
                        </div>
                        <div className="setting-item-control">
                            <input
                                type="text"
                                placeholder="z. B. Projekte"
                                value={setting.label || ""}
                                onChange={(e) =>
                                    setSettingState({
                                        ...setting,
                                        label: e.target.value || undefined,
                                    })
                                }
                            />
                        </div>
                    </div>
                )}
                {!isCalDAV && (
                    // CalDAV can import multiple calendars. Instead of picking
                    // a single color to be used for all calendars, default to the
                    // colors reported from the server. Users can change that later
                    // if they wish.
                    <ColorPicker
                        source={setting}
                        changeListener={makeChangeListener}
                    />
                )}
                {(source.type === "local" || source.type === "project") && (
                    <DirectorySelect
                        source={setting}
                        changeListener={makeChangeListener}
                        directories={directories}
                        title={
                            source.type === "project" ? "Überordner" : "Ordner"
                        }
                        description={
                            source.type === "project"
                                ? "Ordner, dessen Unterordner die Projekte sind (z. B. Projekte)"
                                : "Ordner, in dem die Termine gespeichert werden"
                        }
                    />
                )}
                {source.type === "dailynote" && (
                    <HeadingInput
                        source={setting}
                        changeListener={makeChangeListener}
                        headings={headings}
                    />
                )}
                {source.type === "ical" || source.type === "caldav" ? (
                    <UrlInput
                        source={setting}
                        changeListener={makeChangeListener}
                    />
                ) : null}
                {isCalDAV && (
                    <UsernameInput
                        source={setting}
                        changeListener={makeChangeListener}
                    />
                )}
                {isCalDAV && (
                    <PasswordInput
                        source={setting}
                        changeListener={makeChangeListener}
                    />
                )}
                <div className="setting-item">
                    <div className="setting-item-info" />
                    <div className="setting-control">
                        <button
                            className="mod-cta"
                            type="submit"
                            disabled={submitting}
                        >
                            {submitText}
                        </button>
                    </div>
                </div>
            </form>
        </div>
    );
};
