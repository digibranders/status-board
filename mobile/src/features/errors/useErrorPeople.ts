import { useEffect, useState } from "react";
import { useApp } from "@/core/app/useApp";
import { listPeople } from "@/core/errors/api";
import type { Person } from "@/core/errors/types";

/** Everyone an issue can be assigned to, or null while loading and on a server without triage. */
export function useErrorPeople(): Person[] | null {
    const request = useApp((s) => s.request);
    const live = useApp((s) => s.connectionState === "live");
    const [people, setPeople] = useState<Person[] | null>(null);

    useEffect(() => {
        if (!live) {
            return undefined;
        }
        let active = true;
        listPeople(request)
            .then((list) => active && setPeople(list))
            .catch(() => undefined);
        return () => {
            active = false;
        };
    }, [request, live]);

    return people;
}
