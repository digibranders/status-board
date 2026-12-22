/** Who the signed-in person is to the server. `brands` is null for someone who sees everything. */
export interface Access {
    role: string;
    brands: string[] | null;
}

export interface Permissions {
    /** Channels, servers, error projects and status page settings */
    isAdmin: boolean;
    /** Monitors, maintenance, page updates and error issues */
    canEdit: boolean;
    /** Acknowledge and snooze */
    canRespond: boolean;
    seesErrors: boolean;
    /** Servers, status pages and maintenance */
    seesAll: boolean;
}

/** A server from before team roles sends no access, and everyone there is the owner. */
export function parseAccess(value: unknown): Access {
    if (typeof value !== "object" || value === null || !("role" in value) || typeof value.role !== "string") {
        return { role: "admin", brands: null };
    }
    const brands = "brands" in value && Array.isArray(value.brands) ? value.brands.map(String) : null;
    return { role: value.role, brands };
}

/**
 * What to show someone. Keep it in step with server/team/gate.js, which is what protects the data.
 * Until the server has said who they are, editing stays hidden, but an emergency can always be acknowledged.
 */
export function permissionsOf(access: Access | null): Permissions {
    const isAdmin = access?.role === "admin";
    return {
        isAdmin,
        canEdit: isAdmin || (access?.role === "member" && !access.brands),
        canRespond: access?.role !== "viewer",
        seesErrors: access?.role !== "notify",
        seesAll: isAdmin || !access || (access.role !== "notify" && !access.brands),
    };
}
