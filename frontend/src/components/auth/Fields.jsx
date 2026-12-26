// The pieces the email and password screens share.
import React, { useState } from "react";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";

import { FOCUS } from "@/components/app/AppPage";
import { BOX, FIELD } from "@/components/app/FieldCard";
import { EMAIL_AUTH as IDS } from "@/constants/testIds";
import { cn } from "@/lib/utils";

/**
 * One box, with its label above it. `problem` shows once the box has been
 * left, never while somebody is still typing in it. `required` counts leaving
 * it empty as leaving it, and `reveal` shows every problem at once, after a
 * press on Send. `reserve` keeps the line under the box whether or not it says
 * anything, so a message arriving on blur cannot move the next field away from
 * the finger pressing it.
 */
export const AuthField = React.forwardRef(function AuthField(
    {
        id,
        label,
        value,
        onChange,
        problem = null,
        hint = null,
        testId,
        problemTestId,
        hintTestId,
        required = false,
        reveal = false,
        reserve = false,
        multiline = false,
        trailing = null,
        className,
        ...input
    },
    ref,
) {
    const [touched, setTouched] = useState(false);
    const shown = touched || reveal ? problem : null;
    const note = shown || hint;
    const Input = multiline ? "textarea" : "input";
    return (
        <div>
            <label htmlFor={id} className="mb-1.5 block text-body font-medium">
                {label}
            </label>
            <div className={cn(BOX, "relative rounded-control", shown && "border-destructive")}>
                <Input
                    ref={ref}
                    id={id}
                    data-testid={testId}
                    required={required}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onBlur={() => (value || required) && setTouched(true)}
                    aria-invalid={Boolean(shown) || undefined}
                    aria-describedby={note ? `${id}-note` : undefined}
                    className={cn(FIELD, "min-h-[3rem] rounded-control px-3.5 py-2.5", trailing && "pr-14", className)}
                    {...input}
                />
                {trailing}
            </div>
            {(note || reserve) && (
                <p
                    id={`${id}-note`}
                    aria-live="polite"
                    data-testid={
                        shown ? problemTestId || `${testId}-problem` : hintTestId || `${testId}-hint`
                    }
                    className={cn(
                        "mt-1.5 text-meta leading-snug",
                        reserve && "min-h-[1.25rem]",
                        shown ? "text-destructive" : "text-muted-foreground",
                    )}
                >
                    {note}
                </p>
            )}
        </div>
    );
});

/** A password box somebody can look into, which is why nothing here asks for
 * the same password twice. */
export function PasswordField(props) {
    const [visible, setVisible] = useState(false);
    const Icon = visible ? EyeOff : Eye;
    return (
        <AuthField
            {...props}
            type={visible ? "text" : "password"}
            trailing={
                <button
                    type="button"
                    data-testid={`${props.testId}-toggle`}
                    onClick={() => setVisible((v) => !v)}
                    aria-label={visible ? "Hide password" : "Show password"}
                    className={`absolute inset-y-0 right-1 grid w-12 place-items-center rounded-xl text-muted-foreground hover:text-foreground ${FOCUS}`}
                >
                    <Icon className="h-5 w-5" aria-hidden="true" />
                </button>
            }
        />
    );
}

export function AuthError({ children }) {
    if (!children) return null;
    return (
        <div
            role="alert"
            data-testid={IDS.error}
            className="flex items-start gap-2.5 rounded-lg bg-destructive/10 p-4"
        >
            <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-destructive" aria-hidden="true" />
            <div className="min-w-0 text-body leading-relaxed text-foreground">{children}</div>
        </div>
    );
}

export function SubmitButton({ busy, busyLabel, children, ...rest }) {
    return (
        <button
            type="submit"
            className={`inline-flex min-h-[3.125rem] w-full items-center justify-center rounded-control bg-primary px-6 text-body font-semibold text-primary-foreground transition-colors duration-150 hover:bg-primary/90 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground ${FOCUS}`}
            {...rest}
            disabled={busy || rest.disabled}
        >
            {busy ? (
                <>
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden="true" />
                    {busyLabel}
                </>
            ) : (
                children
            )}
        </button>
    );
}

/** The white button beside the red one: Google, and the other way in. */
export const WHITE_BUTTON = `inline-flex min-h-[3.125rem] w-full items-center justify-center gap-3 rounded-control border border-line bg-card px-5 text-body font-medium text-foreground transition-colors duration-150 hover:bg-wash disabled:opacity-70 ${FOCUS}`;

/** Between email and WhatsApp. Absent where WhatsApp cannot send a code. */
export function MethodSwitch({ available, method, setMethod }) {
    if (!available) return null;
    const toWhatsapp = method === "email";
    return (
        <button
            type="button"
            data-testid={IDS.methodSwitch}
            onClick={() => setMethod(toWhatsapp ? "whatsapp" : "email")}
            className={`mt-3 ${WHITE_BUTTON}`}
        >
            {toWhatsapp ? "Use WhatsApp instead" : "Use email and password instead"}
        </button>
    );
}
