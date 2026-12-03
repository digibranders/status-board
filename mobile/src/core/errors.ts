/** A message safe to show to the user for anything that was thrown. */
export function messageOf(error: unknown): string {
    return error instanceof Error && error.message ? error.message : "Something went wrong. Try again.";
}
