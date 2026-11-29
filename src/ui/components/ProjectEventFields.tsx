import * as React from "react";
import { useState } from "react";
import { FieldDefinition } from "../../types/event_notes";

/** A note that can be chosen in a link field. */
export type LinkOption = { name: string; link: string };

const linkName = (link: string) =>
    link
        .replace(/^\[\[/, "")
        .replace(/\]\]$/, "")
        .split("|")
        .pop()!
        .split("/")
        .pop()!;

const toLink = (text: string, options: LinkOption[]): string | null => {
    const trimmed = text.trim();
    if (!trimmed) {
        return null;
    }
    const option = options.find(
        (o) => o.name.toLowerCase() === trimmed.toLowerCase()
    );
    if (option) {
        return option.link;
    }
    return trimmed.startsWith("[[") ? trimmed : `[[${trimmed}]]`;
};

const asArray = (v: unknown): string[] =>
    Array.isArray(v)
        ? v.filter((x): x is string => typeof x === "string")
        : typeof v === "string" && v
        ? [v]
        : [];

interface ChipsProps {
    id: string;
    values: string[];
    onChange: (values: string[]) => void;
    /** Converts typed text into a stored value. */
    toValue: (text: string) => string | null;
    display: (value: string) => string;
    suggestions?: LinkOption[];
    placeholder?: string;
}

/** Several values: one chip per value plus an input to add more. */
const Chips = ({
    id,
    values,
    onChange,
    toValue,
    display,
    suggestions,
    placeholder,
}: ChipsProps) => {
    const [text, setText] = useState("");
    const add = () => {
        const value = toValue(text);
        if (value && !values.includes(value)) {
            onChange([...values, value]);
        }
        setText("");
    };
    const listId = `${id}-options`;
    return (
        <div className="ofc-chips">
            {values.map((v) => (
                <span key={v} className="ofc-chip">
                    {display(v)}
                    <button
                        type="button"
                        aria-label={`${display(v)} entfernen`}
                        onClick={() => onChange(values.filter((x) => x !== v))}
                    >
                        ×
                    </button>
                </span>
            ))}
            <input
                id={id}
                type="text"
                value={text}
                placeholder={placeholder}
                list={suggestions ? listId : undefined}
                onChange={(e) => {
                    const value = e.target.value;
                    // Picking an entry from the suggestion list adds it at once.
                    if (suggestions?.some((s) => s.name === value)) {
                        const link = toValue(value);
                        if (link && !values.includes(link)) {
                            onChange([...values, link]);
                        }
                        setText("");
                    } else {
                        setText(value);
                    }
                }}
                onKeyDown={(e) => {
                    if (e.key === "Enter") {
                        e.preventDefault();
                        add();
                    }
                }}
                onBlur={add}
            />
            {suggestions && (
                <datalist id={listId}>
                    {suggestions
                        .filter((s) => !values.includes(s.link))
                        .map((s) => (
                            <option key={s.link} value={s.name} />
                        ))}
                </datalist>
            )}
        </div>
    );
};

interface FieldProps {
    field: FieldDefinition;
    value: unknown;
    onChange: (value: unknown) => void;
    linkOptions: LinkOption[];
}

export const FieldInput = ({
    field,
    value,
    onChange,
    linkOptions,
}: FieldProps) => {
    const id = `ofc-field-${field.key}`;
    switch (field.type) {
        case "number":
            return (
                <input
                    id={id}
                    type="number"
                    required={field.required}
                    value={typeof value === "number" ? value : ""}
                    onChange={(e) =>
                        onChange(
                            e.target.value === ""
                                ? undefined
                                : Number(e.target.value)
                        )
                    }
                />
            );
        case "checkbox":
            return (
                <input
                    id={id}
                    type="checkbox"
                    checked={value === true}
                    onChange={(e) => onChange(e.target.checked)}
                />
            );
        case "date":
        case "datetime":
            return (
                <input
                    id={id}
                    type={field.type === "date" ? "date" : "datetime-local"}
                    required={field.required}
                    value={typeof value === "string" ? value : ""}
                    onChange={(e) => onChange(e.target.value || undefined)}
                />
            );
        case "select": {
            const options = field.options || [];
            const current = typeof value === "string" ? value : "";
            return (
                <select
                    id={id}
                    className="dropdown"
                    required={field.required}
                    value={current}
                    onChange={(e) => onChange(e.target.value || undefined)}
                >
                    <option value="">–</option>
                    {/* Keep a value that was removed from the options list. */}
                    {current && !options.includes(current) && (
                        <option value={current}>{current}</option>
                    )}
                    {options.map((o) => (
                        <option key={o} value={o}>
                            {o}
                        </option>
                    ))}
                </select>
            );
        }
        case "list":
            return (
                <Chips
                    id={id}
                    values={asArray(value)}
                    onChange={onChange}
                    toValue={(t) => t.trim() || null}
                    display={(v) => v}
                    suggestions={
                        field.options?.length
                            ? field.options.map((o) => ({ name: o, link: o }))
                            : undefined
                    }
                    placeholder={
                        field.options?.length
                            ? "Auswählen oder eigenen Wert eingeben"
                            : "Eintrag hinzufügen"
                    }
                />
            );
        case "link":
            if (field.multiple) {
                return (
                    <Chips
                        id={id}
                        values={asArray(value)}
                        onChange={onChange}
                        toValue={(t) => toLink(t, linkOptions)}
                        display={linkName}
                        suggestions={linkOptions}
                        placeholder="Name eingeben"
                    />
                );
            }
            return (
                <>
                    <input
                        id={id}
                        type="text"
                        list={`${id}-options`}
                        required={field.required}
                        defaultValue={
                            typeof value === "string" ? linkName(value) : ""
                        }
                        onChange={(e) =>
                            onChange(
                                toLink(e.target.value, linkOptions) ?? undefined
                            )
                        }
                    />
                    <datalist id={`${id}-options`}>
                        {linkOptions.map((s) => (
                            <option key={s.link} value={s.name} />
                        ))}
                    </datalist>
                </>
            );
        case "text":
        default:
            return (
                <input
                    id={id}
                    type="text"
                    required={field.required}
                    value={typeof value === "string" ? value : ""}
                    onChange={(e) => onChange(e.target.value || undefined)}
                />
            );
    }
};

/** True if a required field has no value. */
export const isMissing = (field: FieldDefinition, value: unknown) =>
    field.required &&
    field.type !== "checkbox" &&
    (value === undefined ||
        value === null ||
        value === "" ||
        (Array.isArray(value) && value.length === 0));
