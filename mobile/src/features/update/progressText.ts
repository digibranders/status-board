import type { InstallPhase } from "@/core/update/updateStore";

/**
 * Status line shown while an install runs. Null when nothing is running or it failed.
 * @param phase Current install phase
 * @param progress Fraction downloaded, from 0 to 1
 * @returns Text such as "Downloading 45%", or null
 */
export function installStatusText(phase: InstallPhase, progress: number): string | null {
    if (phase === "downloading") {
        return `Downloading ${Math.round(progress * 100)}%`;
    }
    if (phase === "verifying") {
        return "Checking the download";
    }
    if (phase === "opening") {
        return "Opening the installer";
    }
    return null;
}
