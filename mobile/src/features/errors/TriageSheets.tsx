import type { IgnoreUntil, Person, Priority } from "@/core/errors/types";
import { OptionSheet } from "@/ui/OptionSheet";
import { IGNORE_OPTIONS, IGNORE_UNTIL, PRIORITY_OPTIONS, type IgnoreChoice } from "./logic";

export type TriageSheet = "assignee" | "priority" | "ignore" | null;

const NOTHING_CHOSEN = "";

/** The choices for one or several issues: who works on it, how urgent it is, and how long to ignore it. */
export function TriageSheets({
    open,
    people,
    assigneeId,
    priority,
    onFields,
    onIgnore,
    onClose,
}: {
    open: TriageSheet;
    people: Person[];
    /** Set for a single issue, to mark the current choice */
    assigneeId?: string | null;
    priority?: Priority;
    onFields: (fields: { priority?: Priority; assigneeId?: string }) => void;
    onIgnore: (until: IgnoreUntil | undefined) => void;
    onClose: () => void;
}) {
    return (
        <>
            <OptionSheet
                visible={open === "assignee"}
                title="Assign to"
                options={[{ value: "nobody", label: "Nobody" }, ...people.map(({ id, name }) => ({ value: id, label: name }))]}
                value={assigneeId === undefined ? NOTHING_CHOSEN : (assigneeId ?? "nobody")}
                onSelect={(id) => onFields({ assigneeId: id === "nobody" ? "" : id })}
                onClose={onClose}
            />
            <OptionSheet<Priority | "">
                visible={open === "priority"}
                title="Set priority"
                options={PRIORITY_OPTIONS}
                value={priority ?? NOTHING_CHOSEN}
                onSelect={(value) => value && onFields({ priority: value })}
                onClose={onClose}
            />
            <OptionSheet<IgnoreChoice | "">
                visible={open === "ignore"}
                title="Ignore"
                options={IGNORE_OPTIONS}
                value={NOTHING_CHOSEN}
                onSelect={(value) => value && onIgnore(IGNORE_UNTIL[value])}
                onClose={onClose}
            />
        </>
    );
}
