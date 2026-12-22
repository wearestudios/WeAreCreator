// The pieces the email and password screens share.
import React, { useState } from "react";
import { AlertCircle, Eye, EyeOff, Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EMAIL_AUTH as IDS } from "@/constants/testIds";

/**
 * One labelled box. `problem` shows once the box has been left, never while
 * somebody is still typing in it.
 */
export function AuthField({
    id,
    label,
    value,
    onChange,
    problem = null,
    hint = null,
    testId,
    trailing = null,
    ...input
}) {
    const [touched, setTouched] = useState(false);
    const shown = touched ? problem : null;
    const note = shown || hint;
    return (
        <div>
            <Label
                htmlFor={id}
                className="text-xs uppercase tracking-[0.15em] text-muted-foreground"
            >
                {label}
            </Label>
            <div className="relative mt-2">
                <Input
                    id={id}
                    data-testid={testId}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onBlur={() => value && setTouched(true)}
                    aria-invalid={Boolean(shown) || undefined}
                    aria-describedby={note ? `${id}-note` : undefined}
                    className={
                        "h-11 bg-card/60 text-foreground focus-visible:ring-primary " +
                        (trailing ? "pr-12 " : "") +
                        (shown ? "border-destructive/60" : "border-border")
                    }
                    {...input}
                />
                {trailing}
            </div>
            {note && (
                <p
                    id={`${id}-note`}
                    data-testid={`${testId}-${shown ? "problem" : "hint"}`}
                    className={
                        "mt-2 text-meta leading-relaxed " +
                        (shown ? "text-foreground" : "text-muted-foreground")
                    }
                >
                    {note}
                </p>
            )}
        </div>
    );
}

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
                    className="absolute inset-y-0 right-0 grid w-11 place-items-center text-muted-foreground transition-colors duration-200 hover:text-foreground"
                >
                    <Icon className="h-4 w-4" aria-hidden="true" />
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
            className="flex items-start gap-2.5 rounded-md border border-destructive/30 bg-destructive/10 p-3.5"
        >
            <AlertCircle className="mt-0.5 h-4 w-4 flex-none text-destructive" aria-hidden="true" />
            <div className="min-w-0 text-body leading-relaxed text-foreground">{children}</div>
        </div>
    );
}

export function SubmitButton({ busy, busyLabel, children, ...rest }) {
    return (
        <Button
            type="submit"
            className="h-11 w-full rounded-full bg-primary text-primary-foreground hover:bg-primary-hover"
            {...rest}
            disabled={busy || rest.disabled}
        >
            {busy ? (
                <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {busyLabel}
                </>
            ) : (
                children
            )}
        </Button>
    );
}

/** Between email and WhatsApp. Absent where WhatsApp cannot send a code. */
export function MethodSwitch({ available, method, setMethod }) {
    if (!available) return null;
    const toWhatsapp = method === "email";
    return (
        <button
            type="button"
            data-testid={IDS.methodSwitch}
            onClick={() => setMethod(toWhatsapp ? "whatsapp" : "email")}
            className="mt-4 inline-flex min-h-[2.75rem] w-full items-center justify-center rounded-full border border-border text-meta text-foreground transition-colors duration-200 hover:bg-tint/5"
        >
            {toWhatsapp ? "Use WhatsApp instead" : "Use email and password instead"}
        </button>
    );
}
