import { DateTime } from "luxon";
import * as React from "react";
import { useEffect, useRef, useState } from "react";
import { CalendarInfo, OFCEvent } from "../../types";
import { CORE_KEYS, FieldDefinition } from "../../types/event_notes";
import { FieldInput, isMissing, LinkOption } from "./ProjectEventFields";

export type ProjectOption = { name: string; path: string; link: string };

const addDays = (date: string, days: number) =>
    DateTime.fromISO(date).plus({ days }).toISODate() as string;

/** The date and time fields of an event, whatever its type. */
type EventTimes = {
    type?: string;
    allDay?: boolean;
    date?: string;
    endDate?: string | null;
    startTime?: string;
    endTime?: string | null;
};

/** Start of an event as "YYYY-MM-DD" (all-day) or "YYYY-MM-DDTHH:mm". */
function initialStartOf(event: Partial<OFCEvent> | undefined): string {
    const e = event as EventTimes | undefined;
    if (!e || e.type === "recurring" || e.type === "rrule" || !e.date) {
        return "";
    }
    if (e.allDay) {
        return e.date;
    }
    return `${e.date}T${e.startTime || "09:00"}`;
}

function initialEndOf(
    event: Partial<OFCEvent> | undefined,
    start: string,
    durationMinutes: number
): string {
    const e = event as EventTimes | undefined;
    if (!start || !e || e.type === "recurring" || e.type === "rrule") {
        return "";
    }
    if (e.allDay) {
        // The plugin stores an exclusive end date, the form shows the last day.
        const last = e.endDate ? addDays(e.endDate, -1) : start;
        return last > start ? last : start;
    }
    if (e.endTime) {
        return `${e.endDate || e.date}T${e.endTime}`;
    }
    return DateTime.fromISO(start)
        .plus({ minutes: durationMinutes })
        .toFormat("yyyy-MM-dd'T'HH:mm");
}

function makeChangeListener<T>(
    setState: React.Dispatch<React.SetStateAction<T>>,
    fromString: (val: string) => T
): React.ChangeEventHandler<HTMLInputElement | HTMLSelectElement> {
    return (e) => setState(fromString(e.target.value));
}

interface DayChoiceProps {
    code: string;
    label: string;
    isSelected: boolean;
    onClick: (code: string) => void;
}
const DayChoice = ({ code, label, isSelected, onClick }: DayChoiceProps) => (
    <button
        type="button"
        style={{
            marginLeft: "0.25rem",
            marginRight: "0.25rem",
            padding: "0",
            backgroundColor: isSelected
                ? "var(--interactive-accent)"
                : "var(--interactive-normal)",
            color: isSelected ? "var(--text-on-accent)" : "var(--text-normal)",
            borderStyle: "solid",
            borderWidth: "1px",
            borderRadius: "50%",
            width: "25px",
            height: "25px",
        }}
        onClick={() => onClick(code)}
    >
        <b>{label[0]}</b>
    </button>
);

const DAY_MAP = {
    U: "Sunday",
    M: "Monday",
    T: "Tuesday",
    W: "Wednesday",
    R: "Thursday",
    F: "Friday",
    S: "Saturday",
};

const DaySelect = ({
    value: days,
    onChange,
}: {
    value: string[];
    onChange: (days: string[]) => void;
}) => {
    return (
        <div>
            {Object.entries(DAY_MAP).map(([code, label]) => (
                <DayChoice
                    key={code}
                    code={code}
                    label={label}
                    isSelected={days.includes(code)}
                    onClick={() =>
                        days.includes(code)
                            ? onChange(days.filter((c) => c !== code))
                            : onChange([code, ...days])
                    }
                />
            ))}
        </div>
    );
};

interface EditEventProps {
    submit: (frontmatter: OFCEvent, calendarIndex: number) => Promise<void>;
    readonly calendars: {
        id: string;
        name: string;
        /** Display name chosen by the user. */
        label?: string;
        type: CalendarInfo["type"];
        /** Only for project calendars. */
        projects?: ProjectOption[];
    }[];
    defaultCalendarIndex: number;
    /** Additional properties of event notes in project calendars. */
    eventFields?: FieldDefinition[];
    /** Suggestions for link fields, by field key. */
    linkOptions?: Record<string, LinkOption[]>;
    defaultDurationMinutes?: number;
    /** Path of the project folder of the event being edited. */
    initialProjectPath?: string;
    initialEvent?: Partial<OFCEvent>;
    open?: () => Promise<void>;
    deleteEvent?: () => Promise<void>;
}

export const EditEvent = ({
    initialEvent,
    submit,
    open,
    deleteEvent,
    calendars,
    defaultCalendarIndex,
    eventFields = [],
    linkOptions = {},
    defaultDurationMinutes = 60,
    initialProjectPath = "",
}: EditEventProps) => {
    const [date, setDate] = useState(
        initialEvent
            ? initialEvent.type === "single"
                ? initialEvent.date
                : initialEvent.type === "recurring"
                ? initialEvent.startRecur
                : initialEvent.type === "rrule"
                ? initialEvent.startDate
                : ""
            : ""
    );
    const [endDate, setEndDate] = useState(
        initialEvent && initialEvent.type === "single"
            ? initialEvent.endDate
            : undefined
    );

    let initialStartTime = "";
    let initialEndTime = "";
    if (initialEvent) {
        // @ts-ignore
        const { startTime, endTime } = initialEvent;
        initialStartTime = startTime || "";
        initialEndTime = endTime || "";
    }

    const [startTime, setStartTime] = useState(initialStartTime);
    const [endTime, setEndTime] = useState(initialEndTime);
    const [title, setTitle] = useState(initialEvent?.title || "");
    const [isRecurring, setIsRecurring] = useState(
        initialEvent?.type === "recurring" || false
    );
    const [endRecur, setEndRecur] = useState("");

    const [daysOfWeek, setDaysOfWeek] = useState<string[]>(
        (initialEvent?.type === "recurring" ? initialEvent.daysOfWeek : []) ||
            []
    );

    const [allDay, setAllDay] = useState(initialEvent?.allDay || false);

    const [calendarIndex, setCalendarIndex] = useState(defaultCalendarIndex);

    const [complete, setComplete] = useState(
        initialEvent?.type === "single" &&
            initialEvent.completed !== null &&
            initialEvent.completed !== undefined
            ? initialEvent.completed
            : false
    );

    const [isTask, setIsTask] = useState(
        initialEvent?.type === "single" &&
            initialEvent.completed !== undefined &&
            initialEvent.completed !== null
    );

    // Project calendar state.
    const [meta, setMeta] = useState<Record<string, unknown>>(
        initialEvent?.meta || {}
    );
    const [projectPath, setProjectPath] = useState(initialProjectPath);
    const initialStart = initialStartOf(initialEvent);
    const [start, setStart] = useState(initialStart);
    const [end, setEnd] = useState(
        initialEndOf(initialEvent, initialStart, defaultDurationMinutes)
    );
    const [error, setError] = useState<string | null>(null);
    const selectedCalendar = calendars[calendarIndex];
    const isProject = selectedCalendar?.type === "project";
    const projects = selectedCalendar?.projects || [];

    const setProjectAllDay = (value: boolean) => {
        setAllDay(value);
        if (value) {
            setStart(start.split("T")[0]);
            setEnd(end.split("T")[0]);
        } else if (start) {
            const newStart = start.includes("T") ? start : `${start}T09:00`;
            setStart(newStart);
            setEnd(
                DateTime.fromISO(newStart)
                    .plus({ minutes: defaultDurationMinutes })
                    .toFormat("yyyy-MM-dd'T'HH:mm")
            );
        }
    };

    const buildProjectEvent = (): OFCEvent | null => {
        const project = projects.find((p) => p.path === projectPath);
        if (!project) {
            setError("Bitte ein Projekt auswählen.");
            return null;
        }
        const missing = eventFields.filter(
            (f) => f.visible && isMissing(f, meta[f.key])
        );
        if (missing.length > 0) {
            setError(
                `Bitte ausfüllen: ${missing.map((f) => f.label).join(", ")}.`
            );
            return null;
        }
        if (!start) {
            setError("Bitte einen Beginn angeben.");
            return null;
        }
        const effectiveEnd = end || start;
        if (effectiveEnd < start) {
            setError("Das Ende liegt vor dem Beginn.");
            return null;
        }
        const fullMeta = { ...meta, [CORE_KEYS.project]: project.link };
        const [startDate, startClock] = start.split("T");
        const [endDate, endClock] = effectiveEnd.split("T");
        if (allDay) {
            return {
                title,
                meta: fullMeta,
                type: "single",
                allDay: true,
                date: startDate,
                endDate: endDate > startDate ? addDays(endDate, 1) : null,
            };
        }
        return {
            title,
            meta: fullMeta,
            type: "single",
            allDay: false,
            date: startDate,
            endDate: endDate !== startDate ? endDate : null,
            startTime: startClock || "09:00",
            endTime: endClock || null,
        };
    };

    const titleRef = useRef<HTMLInputElement>(null);
    useEffect(() => {
        if (titleRef.current) {
            titleRef.current.focus();
        }
    }, [titleRef]);

    const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (isProject) {
            const event = buildProjectEvent();
            if (event) {
                setError(null);
                await submit(event, calendarIndex);
            }
            return;
        }
        await submit(
            {
                ...{ title },
                ...(allDay
                    ? { allDay: true }
                    : { allDay: false, startTime: startTime || "", endTime }),
                ...(isRecurring
                    ? {
                          type: "recurring",
                          daysOfWeek: daysOfWeek as (
                              | "U"
                              | "M"
                              | "T"
                              | "W"
                              | "R"
                              | "F"
                              | "S"
                          )[],
                          startRecur: date || undefined,
                          endRecur: endRecur || undefined,
                      }
                    : {
                          type: "single",
                          date: date || "",
                          endDate: endDate || null,
                          completed: isTask ? complete : null,
                      }),
            },
            calendarIndex
        );
    };

    return (
        <>
            <div>
                <p style={{ float: "right" }}>
                    {open && <button onClick={open}>Open Note</button>}
                </p>
            </div>

            <form onSubmit={handleSubmit}>
                <p>
                    <input
                        ref={titleRef}
                        type="text"
                        id="title"
                        value={title}
                        placeholder={"Add title"}
                        required
                        onChange={makeChangeListener(setTitle, (x) => x)}
                    />
                </p>
                <p>
                    <select
                        id="calendar"
                        className="dropdown"
                        value={calendarIndex}
                        onChange={(e) => {
                            const idx = parseInt(e.target.value);
                            if (calendars[idx]?.id !== selectedCalendar?.id) {
                                setProjectPath("");
                            }
                            setCalendarIndex(idx);
                        }}
                    >
                        {calendars.map((cal, idx) =>
                            cal.type === "local" ||
                            cal.type === "dailynote" ||
                            cal.type === "project" ? (
                                <option
                                    key={idx}
                                    value={idx}
                                    disabled={
                                        !(
                                            initialEvent?.title === undefined ||
                                            calendars[defaultCalendarIndex]
                                                ?.type === cal.type
                                        )
                                    }
                                >
                                    {cal.label
                                        ? cal.label
                                        : cal.type === "dailynote"
                                        ? "Daily Note"
                                        : cal.type === "project"
                                        ? `${cal.name} (Projektordner)`
                                        : `${cal.name} (Full note)`}
                                </option>
                            ) : null
                        )}
                    </select>
                </p>
                {isProject && (
                    <div className="ofc-project-fields">
                        <div className="ofc-form-row">
                            <label htmlFor="ofc-project">
                                Zugehöriges Projekt
                            </label>
                            <select
                                id="ofc-project"
                                className="dropdown"
                                required
                                value={projectPath}
                                onChange={(e) => setProjectPath(e.target.value)}
                            >
                                <option value="" disabled>
                                    Projekt auswählen
                                </option>
                                {projects.map((p) => (
                                    <option key={p.path} value={p.path}>
                                        {p.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                        <div className="ofc-form-row">
                            <label htmlFor="ofc-start">Startet</label>
                            <input
                                id="ofc-start"
                                type={allDay ? "date" : "datetime-local"}
                                required
                                value={start}
                                onChange={(e) => {
                                    const value = e.target.value;
                                    // Keep the duration when the start moves.
                                    if (start && end && value) {
                                        const fmt = allDay
                                            ? "yyyy-MM-dd"
                                            : "yyyy-MM-dd'T'HH:mm";
                                        const diff = DateTime.fromISO(end).diff(
                                            DateTime.fromISO(start)
                                        );
                                        setEnd(
                                            DateTime.fromISO(value)
                                                .plus(diff)
                                                .toFormat(fmt)
                                        );
                                    }
                                    setStart(value);
                                }}
                            />
                        </div>
                        <div className="ofc-form-row">
                            <label htmlFor="ofc-end">Endet</label>
                            <input
                                id="ofc-end"
                                type={allDay ? "date" : "datetime-local"}
                                required
                                value={end}
                                min={start}
                                onChange={(e) => setEnd(e.target.value)}
                            />
                        </div>
                        <div className="ofc-form-row">
                            <label htmlFor="ofc-allday">Ganztägig</label>
                            <input
                                id="ofc-allday"
                                type="checkbox"
                                checked={allDay}
                                onChange={(e) =>
                                    setProjectAllDay(e.target.checked)
                                }
                            />
                        </div>
                        {eventFields
                            .filter((f) => f.visible)
                            .map((f) => (
                                <div className="ofc-form-row" key={f.key}>
                                    <label htmlFor={`ofc-field-${f.key}`}>
                                        {f.label}
                                        {f.required ? " *" : ""}
                                    </label>
                                    <FieldInput
                                        field={f}
                                        value={meta[f.key]}
                                        linkOptions={linkOptions[f.key] || []}
                                        onChange={(v) =>
                                            setMeta((m) => ({
                                                ...m,
                                                [f.key]: v,
                                            }))
                                        }
                                    />
                                </div>
                            ))}
                        {error && <p className="ofc-form-error">{error}</p>}
                    </div>
                )}
                {!isProject && (
                    <>
                        <p>
                            {!isRecurring && (
                                <input
                                    type="date"
                                    id="date"
                                    value={date}
                                    required={!isRecurring}
                                    onChange={(e) => setDate(e.target.value)}
                                />
                            )}

                            {allDay ? (
                                <></>
                            ) : (
                                <>
                                    <input
                                        type="time"
                                        id="startTime"
                                        value={startTime}
                                        required
                                        onChange={makeChangeListener(
                                            setStartTime,
                                            (x) => x
                                        )}
                                    />
                                    -
                                    <input
                                        type="time"
                                        id="endTime"
                                        value={endTime}
                                        required
                                        onChange={makeChangeListener(
                                            setEndTime,
                                            (x) => x
                                        )}
                                    />
                                </>
                            )}
                        </p>
                        <p>
                            <label htmlFor="allDay">All day event </label>
                            <input
                                id="allDay"
                                checked={allDay}
                                onChange={(e) => setAllDay(e.target.checked)}
                                type="checkbox"
                            />
                        </p>
                        <p>
                            <label htmlFor="recurring">Recurring Event </label>
                            <input
                                id="recurring"
                                checked={isRecurring}
                                onChange={(e) =>
                                    setIsRecurring(e.target.checked)
                                }
                                type="checkbox"
                            />
                        </p>

                        {isRecurring && (
                            <>
                                <DaySelect
                                    value={daysOfWeek}
                                    onChange={setDaysOfWeek}
                                />
                                <p>
                                    Starts recurring
                                    <input
                                        type="date"
                                        id="startDate"
                                        value={date}
                                        onChange={(e) =>
                                            setDate(e.target.value)
                                        }
                                    />
                                    and stops recurring
                                    <input
                                        type="date"
                                        id="endDate"
                                        value={endRecur}
                                        onChange={makeChangeListener(
                                            setEndRecur,
                                            (x) => x
                                        )}
                                    />
                                </p>
                            </>
                        )}
                        <p>
                            <label htmlFor="task">Task Event </label>
                            <input
                                id="task"
                                checked={isTask}
                                onChange={(e) => {
                                    setIsTask(e.target.checked);
                                }}
                                type="checkbox"
                            />
                        </p>

                        {isTask && (
                            <>
                                <label htmlFor="taskStatus">Complete? </label>
                                <input
                                    id="taskStatus"
                                    checked={
                                        !(
                                            complete === false ||
                                            complete === undefined
                                        )
                                    }
                                    onChange={(e) =>
                                        setComplete(
                                            e.target.checked
                                                ? DateTime.now().toISO()
                                                : false
                                        )
                                    }
                                    type="checkbox"
                                />
                            </>
                        )}
                    </>
                )}
                <p
                    style={{
                        display: "flex",
                        justifyContent: "space-between",
                        width: "100%",
                    }}
                >
                    <button type="submit"> Save Event </button>
                    <span>
                        {deleteEvent && (
                            <button
                                type="button"
                                style={{
                                    backgroundColor:
                                        "var(--interactive-normal)",
                                    color: "var(--background-modifier-error)",
                                    borderColor:
                                        "var(--background-modifier-error)",
                                    borderWidth: "1px",
                                    borderStyle: "solid",
                                }}
                                onClick={deleteEvent}
                            >
                                Delete Event
                            </button>
                        )}
                    </span>
                </p>
            </form>
        </>
    );
};
