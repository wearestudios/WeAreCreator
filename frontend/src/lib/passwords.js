// What a password has to be, said while it is being typed.
//
// The server decides (`_password_refusal`), and also refuses the handful of
// passwords everybody guesses. This is the half worth saying before the button
// is pressed. The numbers are mirrored, and a test fails if they drift.
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 72;

/** The problem with a new password as a sentence, or null. */
export function passwordProblem(value) {
    if (!value) return "Choose a password.";
    if (value.length < PASSWORD_MIN_LENGTH) {
        return `Use at least ${PASSWORD_MIN_LENGTH} characters.`;
    }
    // Bytes, not characters: that is what the hash counts.
    if (new TextEncoder().encode(value).length > PASSWORD_MAX_LENGTH) {
        return `Use at most ${PASSWORD_MAX_LENGTH} characters.`;
    }
    if (value.trim() !== value) return "Passwords can't start or end with a space.";
    return null;
}

/** The problem with an email address as a sentence, or null. */
export function emailProblem(value) {
    const v = (value || "").trim();
    if (!v) return "Enter your email address.";
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) {
        return "That doesn't look like an email address.";
    }
    return null;
}
