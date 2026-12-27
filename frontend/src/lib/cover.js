// A brief with no picture and a brand with no mark are drawn as an initial.

/** The letter drawn on a fallback cover or a monogram avatar. */
export function initialOf(...candidates) {
    for (const value of candidates) {
        const first = String(value || "").trim().charAt(0);
        if (first) return first.toUpperCase();
    }
    return "?";
}
