// Contact — the form, the two partners, and the address.
//
// **A React route, not a server-rendered page**, which is the trade
// `/for-brands` makes and the reasoning is in CLAUDE.md under "Why they are
// not server-rendered". The pages the backend renders — `/c/{id}`,
// `/brands/{id}`, `/work` — are written to be *sent* or to be *found*, where
// the shared link is the pitch and a crawler that runs no JavaScript has to
// read it. This one links sideways to the other marketing pages and nobody
// pastes a contact page into a chat as a pitch. The cost is the same one the
// audience pages pay: a non-JS crawler reads `public/index.html`'s static
// tags, so a link to this previews with the site-wide card. `PageMeta` states
// that at the top of its own file and says how to buy it back.
//
// **The form posts to `POST /public/contact`**, which is unauthenticated by
// design — the creator survey is the precedent and the server-side reasoning
// lives beside that route.
//
// Two conventions this inherits rather than reinvents:
//
//   - **`validatePhone` is the OTP form's**, so the one place that knows what
//     an Indian mobile looks like stays one place. It names three distinct
//     problems — no country code, too short, not an Indian mobile — rather
//     than answering all of them with "invalid".
//   - **Validation fires on blur, not on submit**, which is what `OtpForm`
//     sets. Being told at the end that four fields were wrong is being told
//     too late to do anything about it cheaply.
import React, { useEffect, useRef, useState } from "react";
import { Check, Mail, MessageCircle, Phone } from "lucide-react";

import { FOCUS } from "@/components/app/AppPage";
import { AuthError, AuthField, SubmitButton } from "@/components/auth/Fields";
import { Card, Cta, ROW } from "@/components/marketing/PublicParts";
import { MarketingPage } from "@/components/marketing/Sections";
import { validatePhone, normalizePhone } from "@/components/OtpForm";
import { ASK } from "@/content/marketing";
import { useOptimisticAction } from "@/lib/useOptimistic";
import { api, formatApiError } from "@/lib/api";
import {
    CONTACT_EMAIL,
    CONTACT_PEOPLE,
    formatPhone,
    whatsappHref,
} from "@/lib/siteNav";
import { CONTACT as IDS } from "@/constants/testIds";

/** Every word on the page, in one object, under 200. */
const COPY = {
    heading: "Tell us what you're planning.",
    line: "A real person reads every message, and answers within one working day.",

    nameLabel: "Your name",
    phoneLabel: "WhatsApp number",
    phoneHelp: "With the country code, so we can reply there.",
    emailLabel: "Email (optional)",
    roleLabel: "Who is writing",
    messageLabel: "What is this about?",
    send: "Send",
    sending: "Sending…",

    doneHeading: "Thanks, that reached us.",
    doneLine: "We'll reply on WhatsApp within one working day. Here is what you sent.",
};

const ROLES = [
    { value: "brand", label: "I'm a brand" },
    { value: "creator", label: "I'm a creator" },
    { value: "other", label: "Something else" },
];

const MESSAGE_MAX = 2000;

/**
 * How long the page must have been open before a submission is believed.
 *
 * **A honeypot and a clock, and no CAPTCHA.** A CAPTCHA taxes every real
 * person to inconvenience a script, on a form whose whole job is to be easy
 * to use. Three seconds is below what anyone can type a name, a number and a
 * sentence in, and far above what a script spends.
 */
const MIN_SECONDS_ON_PAGE = 3;

function problemsWith(v) {
    return {
        name: v.name.trim() ? null : "Please tell us your name.",
        whatsapp: validatePhone(v.whatsapp),
        role: v.role ? null : "Pick the one that fits.",
        message: v.message.trim() ? null : "Please tell us what this is about.",
    };
}

const WAY_ON = `inline-flex min-h-[2.75rem] items-center gap-2 rounded-sm text-body font-medium underline-offset-4 hover:underline ${FOCUS}`;

/** One of the two people behind the product, with both ways to reach them.
 * The stored number is bare E.164, which is what each href wants. */
const Person = ({ person }) => (
    <li
        data-testid={IDS.person(person.phone)}
        className="flex flex-wrap items-center justify-between gap-x-4 border-t border-border py-3"
    >
        <p className="text-body">
            <span className="font-semibold">{person.name}</span>
            <span className="text-muted-foreground">, {person.role}</span>
        </p>
        <p className="flex flex-wrap items-center gap-x-5">
            <a
                href={whatsappHref(person.phone)}
                target="_blank"
                rel="noreferrer"
                data-testid={IDS.whatsappLink(person.phone)}
                className={WAY_ON}
            >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                WhatsApp
            </a>
            <a
                href={`tel:${person.phone}`}
                data-testid={IDS.telLink(person.phone)}
                className={WAY_ON}
            >
                <Phone className="h-4 w-4" aria-hidden="true" />
                {formatPhone(person.phone)}
            </a>
        </p>
    </li>
);

export default function Contact() {
    const [values, setValues] = useState({
        name: "", whatsapp: "", email: "", role: "", message: "",
    });
    // Whether Send has been pressed: every problem shows at once after that.
    const [tried, setTried] = useState(false);
    const [sent, setSent] = useState(null);
    const [refusal, setRefusal] = useState(null);
    const { pending, run } = useOptimisticAction();
    const openedAt = useRef(Date.now());
    // Visually hidden, never focusable, and never shown to anybody. A filled
    // one is a script.
    const honeypot = useRef(null);

    useEffect(() => {
        openedAt.current = Date.now();
    }, []);

    const problems = problemsWith(values);
    const field = (key) => ({
        id: `contact-${key}`,
        testId: IDS[key],
        problemTestId: IDS.error(`contact-${key}`),
        value: values[key],
        onChange: (value) => setValues((v) => ({ ...v, [key]: value })),
        problem: problems[key],
        reveal: tried,
        reserve: true,
        required: true,
    });

    async function onSubmit(e) {
        e.preventDefault();
        setRefusal(null);
        setTried(true);
        if (Object.values(problems).some(Boolean)) return;

        // The two quiet checks. Both fail silently as a success, because a
        // script learning which one caught it is a script that gets past the
        // next one.
        const tooQuick =
            (Date.now() - openedAt.current) / 1000 < MIN_SECONDS_ON_PAGE;
        if (honeypot.current?.value || tooQuick) {
            setSent({ ...values });
            return;
        }

        const reached = await run(
            () =>
                api.post("/public/contact", {
                    name: values.name.trim(),
                    whatsapp: normalizePhone(values.whatsapp),
                    email: values.email.trim() || null,
                    role: values.role,
                    message: values.message.trim(),
                }),
            { onError: (err) => setRefusal(formatApiError(err)) },
        );
        if (reached) setSent({ ...values });
    }

    return (
        <MarketingPage
            testid={IDS.page}
            title="Contact WeAre Creators"
            description="Talk to the people who run WeAre Creators. Send a message, or reach either founder directly on WhatsApp. We answer within one working day."
            path="/contact"
        >
            <div className={`${ROW} lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]`}>
                <Card className="justify-between gap-12 md:p-9">
                    <div>
                        <h1 className="site-h1 max-w-[11ch]">{COPY.heading}</h1>
                        <p className="mt-4 max-w-md text-body-lg md:text-xl">{COPY.line}</p>
                        <Cta ask={ASK.chatWhatsapp} look="black" className="mt-7" />
                    </div>
                    <div>
                        <ul>
                            {CONTACT_PEOPLE.map((person) => (
                                <Person key={person.phone} person={person} />
                            ))}
                        </ul>
                        <p className="border-t border-border pt-3">
                            <a
                                href={`mailto:${CONTACT_EMAIL}`}
                                data-testid={IDS.emailLink}
                                className={WAY_ON}
                            >
                                <Mail className="h-4 w-4" aria-hidden="true" />
                                {CONTACT_EMAIL}
                            </a>
                        </p>
                    </div>
                </Card>

                {/* **Masked for the public-site recorder**, the form and the
                    confirmation both: the confirmation echoes the message
                    back, and a message is where somebody types their number.
                    See `AnalyticsGate`. */}
                <div data-clarity-mask="true" className="app-card md:p-7">
                    {sent ? (
                        /* **The answers stay on screen.** Clearing the form
                           back to empty reads as the submission having
                           vanished, which is the one thing a confirmation has
                           to rule out. */
                        <div data-testid={IDS.done}>
                            <span className="grid h-12 w-12 place-items-center rounded-pill bg-foreground text-background">
                                <Check className="h-6 w-6" aria-hidden="true" />
                            </span>
                            <h2 className="site-h3 mt-5">{COPY.doneHeading}</h2>
                            <p className="mt-2 text-body-lg text-muted-foreground">{COPY.doneLine}</p>
                            <p
                                data-testid={IDS.doneEcho}
                                className="mt-5 whitespace-pre-wrap break-words rounded-lg bg-muted p-5 text-body-lg"
                            >
                                {sent.message}
                            </p>
                        </div>
                    ) : (
                        <form
                            data-testid={IDS.form}
                            onSubmit={onSubmit}
                            noValidate
                            className="flex h-full flex-col gap-1.5"
                        >
                            {/* Off-screen rather than `display:none`, and
                                `tabIndex={-1}` so it is never reachable by
                                keyboard. */}
                            <input
                                ref={honeypot}
                                type="text"
                                name="company"
                                tabIndex={-1}
                                autoComplete="off"
                                aria-hidden="true"
                                data-testid={IDS.honeypot}
                                className="pointer-events-none absolute left-[-9999px] h-px w-px opacity-0"
                            />

                            <div role="group" aria-label={COPY.roleLabel}>
                                <div className="flex flex-wrap gap-2">
                                    {ROLES.map((r) => (
                                        <button
                                            key={r.value}
                                            type="button"
                                            data-testid={IDS.role(r.value)}
                                            aria-pressed={values.role === r.value}
                                            onClick={() => setValues((v) => ({ ...v, role: r.value }))}
                                            className={`min-h-[2.875rem] rounded-pill px-5 text-body font-semibold transition-colors duration-150 ${FOCUS} ${
                                                values.role === r.value
                                                    ? "bg-foreground text-background"
                                                    : "bg-muted text-foreground hover:bg-border"
                                            }`}
                                        >
                                            {r.label}
                                        </button>
                                    ))}
                                </div>
                                <p
                                    data-testid={IDS.error("contact-role")}
                                    aria-live="polite"
                                    className="mt-1.5 min-h-[1.25rem] px-1 text-meta leading-snug text-destructive"
                                >
                                    {tried ? problems.role : null}
                                </p>
                            </div>

                            <AuthField {...field("name")} label={COPY.nameLabel} autoComplete="name" />
                            <AuthField
                                {...field("whatsapp")}
                                label={COPY.phoneLabel}
                                hint={COPY.phoneHelp}
                                type="tel"
                                inputMode="tel"
                                autoComplete="tel"
                                placeholder="+91 98765 43210"
                            />
                            <AuthField
                                {...field("email")}
                                label={COPY.emailLabel}
                                type="email"
                                autoComplete="email"
                                required={false}
                            />
                            <AuthField
                                {...field("message")}
                                label={COPY.messageLabel}
                                multiline
                                rows={5}
                                maxLength={MESSAGE_MAX}
                                className="block resize-y leading-relaxed"
                            />

                            {refusal && (
                                <div data-testid={IDS.refusal}>
                                    <AuthError>{refusal}</AuthError>
                                </div>
                            )}
                            <SubmitButton data-testid={IDS.submit} busy={pending} busyLabel={COPY.sending}>
                                {COPY.send}
                            </SubmitButton>
                        </form>
                    )}
                </div>
            </div>
        </MarketingPage>
    );
}
