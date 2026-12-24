import React from "react";
import { Link } from "react-router-dom";
import { FOCUS } from "@/components/app/AppPage";
import { Card, ROW } from "@/components/marketing/PublicParts";
import { MarketingPage } from "@/components/marketing/Sections";
import { CIRCUMVENTION } from "@/constants/testIds";
import { CIRCUMVENTION_TERMS } from "@/lib/platformTerms";

/**
 * Terms and privacy.
 *
 * Signup records consent against the account (`terms_accepted_at` +
 * `terms_version`), so these pages have to exist and be reachable — a consent
 * record that points at nothing is worth nothing.
 *
 * THE COPY BELOW IS A PLAIN-ENGLISH DESCRIPTION of what the product actually
 * does with the data. It is not legal text and has not been reviewed by a
 * lawyer. Replace both sections with the real documents, and bump
 * TERMS_VERSION in the backend when you do, so it's clear who accepted which
 * version.
 *
 * It is kept accurate on purpose: a privacy page that describes a data flow
 * the product no longer has is worse than a placeholder, because somebody
 * reads it and believes it. The last review found exactly that — this page
 * still said contact details were handed to a brand on acceptance, months
 * after that was removed everywhere in the product.
 *
 * ---------------------------------------------------------------------------
 * NEEDS A LAWYER — do not invent language for these. Each is a real question
 * this product raises and none of them is answerable by reading the code:
 *
 *   - DPDP Act 2023 duties: the consent notice's required form, the grievance
 *     officer's name and address, and what a "significant data fiduciary"
 *     obligation would mean at scale. We record consent at signup
 *     (`terms_accepted_at` + `terms_version`) but the notice itself is not
 *     drafted.
 *   - Retention periods. `RETENTION_DAYS` in server.py is now a real table
 *     rather than a shrug, and the page below quotes it — but the numbers in
 *     it are a considered guess at the statutory minimums, not advice. Two of
 *     the rows are the actual open questions: how long a *rejected* business's
 *     documents may be held (the accepted case is a year after the decision,
 *     the rejected one has no obvious anchor), and whether an audit line
 *     naming a person is a record we are obliged to keep or personal data we
 *     are obliged to erase. Where the two duties conflict the code keeps the
 *     line and erases the name; somebody has to say whether that is right.
 *   - Contact enquiries, which are new and are a third case. A row carries a
 *     name, a WhatsApp number and free text, and is attached to **no
 *     account** — so the erasure flow at `/account/deletion-requests` cannot
 *     reach it, because that flow starts from a signed-in user. Whether an
 *     erasure request from somebody who never had an account must be honoured
 *     for these rows, and through what channel, is a real question that is not
 *     answered in the code. The page tells people to write in and ask, which
 *     is a process rather than a legal position.
 *   - Erasure, now that it exists. `_erase_personal_data` takes a defensible
 *     position — remove the person, keep the anonymised transaction — but
 *     whether an anonymised collaboration row is still personal data, how long
 *     it may be held, and whether a deletion request may ever be *refused*
 *     rather than deferred are all questions for a lawyer. The product defers
 *     while work is in flight and declines only with a reason.
 *   - Withholding. The platform records the TDS an admin enters and computes
 *     no rate anywhere. Which section applies, thresholds, and what an
 *     inoperative PAN means for the rate are not decided in code, and the
 *     certificate a creator is entitled to is not issued by this product.
 *   - Identity and business documents (GST certificates, FSSAI licences,
 *     registration papers) carry directors' names and registered addresses.
 *     How long we may hold them after a verification decision is a legal
 *     question, not a product one.
 *   - Unpublished draft content. A creator's draft sits on our disk before it
 *     is public; who may see it, and for how long we keep it after a campaign
 *     closes, wants a clause rather than a paragraph.
 *   - Location coordinates are precise enough to identify a home. Whether
 *     that is sensitive personal data under the DPDP Act is a lawyer's call.
 *   - Content licensing: the brief states reuse terms in prose. Whether that
 *     forms a licence, and what happens on cancellation, is unresolved here.
 *   - Instagram data received through the official API is subject to Meta's
 *     platform terms as well as ours. Those obligations are not described.
 * ---------------------------------------------------------------------------
 */

const CONTACT = "creators@wearemonk.in";

const LINK = "font-medium text-foreground underline underline-offset-4";

const Section = ({ title, children }) => (
    <section className="border-t border-border py-8 first:border-t-0 first:pt-0 last:pb-0">
        <h2 className="text-[1.375rem] font-semibold leading-snug">{title}</h2>
        <div className="mt-3 space-y-4 text-body leading-relaxed text-muted-foreground">
            {children}
        </div>
    </section>
);

const DOCUMENTS = [
    { path: "/terms", label: "Terms" },
    { path: "/privacy", label: "Privacy" },
];

const Shell = ({ path, title, standfirst, children }) => (
    <MarketingPage testid="legal-page" title={title} description={standfirst} path={path}>
        <div className={`${ROW} lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:items-start`}>
            <Card className="lg:sticky lg:top-4 lg:min-h-[32rem]">
                <h1 className="site-h1 max-w-[8ch]">{title}</h1>
                <p className="mt-4 max-w-md text-body-lg leading-snug">{standfirst}</p>
                <nav aria-label="Legal pages" className="mt-6 flex flex-wrap gap-2">
                    {DOCUMENTS.map((doc) => (
                        <Link
                            key={doc.path}
                            to={doc.path}
                            data-testid={`legal-link-${doc.label.toLowerCase()}`}
                            aria-current={doc.path === path ? "page" : undefined}
                            className={`inline-flex min-h-[2.875rem] items-center rounded-pill px-5 text-body font-semibold transition-colors duration-150 ${FOCUS} ${
                                doc.path === path
                                    ? "bg-foreground text-background"
                                    : "bg-muted hover:bg-border"
                            }`}
                        >
                            {doc.label}
                        </Link>
                    ))}
                </nav>
                <p
                    data-testid="legal-draft-notice"
                    className="mt-8 text-body leading-relaxed text-muted-foreground lg:mt-auto lg:pt-10"
                >
                    This is a plain-English summary of how WeAre Creators works today, published so
                    you can see what you're agreeing to. The full legal document is being finalised.
                    Write to{" "}
                    <a href={`mailto:${CONTACT}`} className={LINK}>
                        {CONTACT}
                    </a>{" "}
                    for a copy or with any question.
                </p>
            </Card>
            <Card className="md:p-9">{children}</Card>
        </div>
    </MarketingPage>
);

export function Terms() {
    return (
        <Shell
            path="/terms"
            title="The terms"
            standfirst="WeAre Creators connects verified creators with brands running paid campaigns. These are the terms you accept when you create an account."
        >
            <Section title="Joining the platform">
                <p>
                    Creators build a profile and are reviewed by the WeAre team before
                    they can apply to a brief. Joining and applying are free, and stay
                    free — there is no subscription and nothing is deducted from a
                    creator's fee.
                </p>
                <p>
                    Brands register in the name of one person at the business, who is the
                    account. A brand is checked against the documents it uploads before
                    it can reach a creator at all. We may decline or remove an account.
                </p>
                <p>
                    Making a material change to a verified profile — your name, your
                    handles, your city or your payout details — puts it back in front of
                    the team before you apply to anything new. Work already accepted
                    carries on.
                </p>
            </Section>

            <Section title="Applying and being chosen">
                <p>
                    A creator applies with a pitch and a quoted fee. The WeAre team checks
                    the application, and the brand decides whether to accept. Either side
                    may decline before the fee is agreed. Applying is not a guarantee of
                    work.
                </p>
                <p>
                    Some campaigns are run by the brand and some by the WeAre Studios
                    team, and each brief says which. That decides who you deal with day to
                    day — who answers your questions, and who reviews what you send.
                </p>
                <p>
                    A brief may be public or invite-only. An invite-only brief is visible
                    only to creators who were invited to it.
                </p>
                {/* **The consequence is stated, and it is the real one.** This
                    is the heaviest term on the platform, so it is written as
                    what happens rather than as a prohibition — a creator has
                    to be able to tell from reading it whether the thing they
                    are about to do is the thing that ends their account.
                    Mirrors `CIRCUMVENTION_TERMS`, which is the same wording
                    read at signup and frozen into the terms at acceptance. */}
                <p data-testid={CIRCUMVENTION.terms}>{CIRCUMVENTION_TERMS}</p>
                <p>
                    We do not read messages to look for this and there is no automatic
                    detection. A brand, a campaign manager or someone here can flag a
                    collaboration as having gone off-platform, saying what they saw; that
                    raises a review and does nothing on its own. Somebody at WeAre reads
                    it and decides, and both the decision and the reason are recorded.
                    Where it is upheld the account is suspended — collaborations,
                    ratings and payment records are kept, not deleted — and the
                    confirmation stays on the record afterwards.
                </p>
            </Section>

            <Section title="Fees and payment">
                <p>
                    Creators receive 100% of the fee agreed on a collaboration. WeAre's
                    platform fee is charged to the brand on top of that amount, and is
                    shown before the brand confirms.
                </p>
                <p>
                    The fee is agreed in writing before anyone shoots. On a fixed-fee
                    brief it is the figure on the brief; on a negotiated one it is
                    whatever the two sides settle on, recorded against the collaboration.
                    Some briefs are barter — a meal, a stay, a product rather than money —
                    and say so on their face.
                </p>
                <p>
                    Payment is released after the brand approves the published content. We
                    pay to the UPI ID or bank account on the creator's profile, and
                    deduct tax at source where the law requires it — the amount
                    withheld is recorded against the payment — which is why PAN is
                    mandatory before a
                    payout.
                </p>
            </Section>

            <Section title="Approval before it goes live">
                <p>
                    On campaigns that ask for it, a creator sends the content for review
                    as a draft — a file or an unlisted link — before publishing anything.
                    Whoever runs the campaign either approves it or asks for changes with
                    a note saying what to change. A draft is held privately and is not
                    shown to anyone outside the campaign.
                </p>
                <p>
                    The creator publishes once the draft is approved, then submits the
                    live links. The brand approves the delivery, and that is what releases
                    payment. Where a campaign does not ask for a draft, the creator
                    publishes and submits the links directly.
                </p>
            </Section>

            <Section title="Cancellations">
                <p>
                    A creator can release a booked slot up to 24 hours before it starts. A
                    collaboration can be cancelled by either side before content is
                    approved. Where a creator has already attended a shoot, we will work
                    with both sides on a fair outcome case by case.
                </p>
            </Section>

            <Section title="Content and rights">
                <p>
                    Creators keep ownership of the content they make. Sending a draft for
                    review does not change that. The brief sets out what the brand may
                    reuse and for how long. Nothing here overrides the terms of the
                    platform the content is published on.
                </p>
                <p>
                    We record how published content performed — reach, engagement and the
                    like — and report it to the brand that paid for it.
                </p>
            </Section>
        </Shell>
    );
}

export function Privacy() {
    return (
        <Shell
            path="/privacy"
            title="Your privacy"
            standfirst="We collect the minimum needed to run collaborations and pay people, and we don't sell any of it."
        >
            <Section title="What we collect">
                <p>
                    <span className="font-medium text-foreground">Everyone:</span> name, WhatsApp
                    number, the email address you sign in with if you signed up
                    with one, and the time you accepted these terms. A password is
                    stored only in scrambled form, which nobody here can read. If you
                    use Google to sign in, Google tells us your name, email address
                    and an account number we use to recognise you. We never see your
                    Google password or anything else in your Google account.
                </p>
                <p>
                    <span className="font-medium text-foreground">Creators:</span> email, profile
                    photo, city, neighbourhood, a short bio, your niches and the
                    platforms you post on, your rate, and links to your work. Your
                    delivery address, and — if you drop a pin — the map coordinates of
                    it. For payouts, whichever you choose: a UPI ID, or the name on
                    your bank account with its account number and IFSC. PAN either
                    way, because it is required before tax can be deducted, and GSTIN
                    if you have one.
                </p>
                <p>
                    <span className="font-medium text-foreground">
                        Creators who connect Instagram:
                    </span>{" "}
                    we use Instagram's official API to read your account's follower
                    count, engagement, and the reach and interactions on posts you
                    submitted as deliverables. We hold an access token for your account,
                    encrypted, and never post or change anything. Disconnect at any time
                    and we stop reading, keeping only the figures already recorded
                    against past work.
                </p>
                <p>
                    <span className="font-medium text-foreground">Brands:</span> business name,
                    legal entity name, business type, category, registered address, GST
                    number and website where you have them, your logo, the outlets you
                    operate — including map coordinates where you set them — and the
                    name, role, work email and WhatsApp number of the person registering
                    on the business's behalf.
                </p>
                <p>
                    <span className="font-medium text-foreground">Business documents:</span> the
                    files you upload to prove the business exists — GST certificate,
                    registration, FSSAI or shop &amp; establishment licence. These carry
                    directors' names and registered addresses, so they are stored apart
                    from everything else and are never served publicly.
                </p>
                <p>
                    <span className="font-medium text-foreground">While a campaign runs:</span> your
                    application and quoted rate, the agreed fee, the slot you booked,
                    whether you checked in at the venue, the draft you sent for review
                    and the links you published, the questions you asked on a campaign,
                    and the payment record. Drafts are held privately until they are
                    published by you.
                </p>
            </Section>

            <Section title="Who sees what">
                <p>
                    Brands see your name, photo, handles and public stats, follower
                    count, engagement rate, city, niches, what you make and your rate.
                </p>
                <p>
                    <span className="font-medium text-foreground">
                        A brand never receives your phone number, WhatsApp number, email
                        or full address
                    </span>{" "}
                    — not at any stage of a collaboration, not in the invite flow, and
                    not in anything they can export. This used to be different: contact
                    details were handed over once a brand accepted you. They are not any
                    more, and a brand reaches you through the platform instead.
                </p>
                <p>
                    The map pin on your address is never shown to a brand at all. The
                    WeAre team running a shoot does see your number, because somebody
                    has to be able to call you on the day.
                </p>
                <p>
                    Payout details are visible only to the WeAre team, and are used only
                    to pay you and to file the tax that goes with it. Business documents
                    are visible only to the WeAre team reviewing them, and every time one
                    is opened it is logged.
                </p>
            </Section>

            <Section title="Who we share it with">
                <p>
                    WhatsApp messages are delivered through AiSensy, and account
                    emails (confirming your address, resetting a password) through
                    Resend. Instagram data comes
                    to us from Meta through the official API when you connect your
                    account — we read, and send nothing back. We share what is necessary
                    with tax authorities and our payment providers. Microsoft Clarity
                    receives masked recordings of visits to our public pages, described
                    below. Nobody else, and we do not sell any of it.
                </p>
            </Section>

            <Section title="Analytics on our public pages">
                <p>
                    The public pages — the home page, the pages for brands and for
                    creators, contact, and these terms — use Microsoft Clarity to
                    count which sections are read and which buttons are pressed, and
                    to record sessions so we can see where a page is confusing. Every
                    form field is masked before it is recorded, and so is the message
                    you send us from the contact page. Nothing is recorded once you
                    are signed in, or on any page that needs you to be.
                </p>
            </Section>

            <Section title="Your rights over your data">
                <p>
                    Write to{" "}
                    <a
                        href={`mailto:${CONTACT}`}
                        className={LINK}
                    >
                        {CONTACT}
                    </a>{" "}
                    to get a copy of everything we hold about you or correct it.
                </p>
                <p>
                    {/* The right, and what exercising it actually does — said
                        here because somebody agreeing to it without being told
                        has not agreed to what happens. */}
                    <span className="font-medium text-foreground">Deleting your account.</span> You
                    can ask for it from your profile page. Somebody reads every request
                    — it is not automatic — and we will tell you when it is done. On
                    erasure your name, number, email, address, map pin, photo, payout
                    details and PAN are removed, your Instagram token is deleted, and
                    the words of anything you wrote in a work note or a question thread
                    are removed. Records of completed collaborations and payments stay,
                    without you in them: they are a brand's proof of what it paid for
                    and our own accounting record, and tax law requires us to keep them.
                </p>
                <p>
                    We cannot erase you while a collaboration is still under way — a
                    shoot booked, a draft waiting, a payment owed. We will tell you
                    which ones, and you can ask again once they have finished.
                </p>
                <p>
                    {/* **The retention section, and it names periods rather
                        than saying "as long as necessary".** The phrase means
                        nothing to the person reading it and everything to the
                        person who wrote it, which is the wrong way round. The
                        numbers here are the ones in RETENTION_DAYS in
                        server.py; if the two ever disagree, the code is what
                        actually happens and this page is the lie. */}
                    <span className="font-medium text-foreground">How long we keep things.</span>{" "}
                    Business verification documents are deleted a year after we verify
                    a brand — they proved the business exists and the decision itself
                    is recorded separately. Unpublished drafts are deleted ninety days
                    after a collaboration closes. Payment records and the log of who did
                    what are kept for eight years, because tax and accounting rules
                    require it. Everything personal — your name, number, email, address,
                    map pin, photo, payout details, PAN and Instagram token — goes on
                    erasure, immediately and permanently.
                </p>
                <p>
                    {/* **The survey is the one thing on this page that holds
                        nothing about you**, so it is said separately rather
                        than folded into the list above — which is about data
                        we hold *because it is yours*. Stating the period here
                        keeps the page level with RETENTION_DAYS, which this
                        prose mirrors rather than reads. */}
                    <span className="font-medium text-foreground">
                        If you answer our creator research survey.
                    </span>{" "}
                    We store your answers and the date you sent them, and nothing else
                    — no name, no number, no email, and no record of your device or
                    where you are. There is no account involved and we cannot tell who
                    sent what, so there is nothing there to look up or erase. Those
                    answers are kept for two years, so we can compare one round of the
                    research against the next.
                </p>
                <p>
                    {/* **A contact enquiry is the opposite case to the survey
                        above it**, which is why it is stated right after: that
                        one holds nothing about anybody, this one holds a name
                        and a number somebody will be rung back on. The period
                        mirrors RETENTION_DAYS, which this prose mirrors
                        rather than reads — if the two disagree, this page is
                        the lie. */}
                    <span className="font-medium text-foreground">
                        If you write to us through the contact form.
                    </span>{" "}
                    We keep your name, the WhatsApp number you gave us, your email if
                    you added one, which of brand or creator you said you were, and
                    whatever you typed in the message — along with the date. We do not
                    record your device or where you were. Those enquiries are kept for
                    two years, so a conversation picked up months later still has the
                    message that started it. An enquiry is not attached to an account,
                    so if you want one removed, write to us and say so.
                </p>
                <p>
                    {/* Said plainly rather than buried: a page that implies
                        certainty it does not have is worse than one that
                        admits the gap, and somebody reading this is entitled
                        to know which parts are settled. */}
                    We are still taking advice on some of this — in particular how long
                    we may hold a rejected business's documents, and whether an audit
                    line naming you is a record we must keep or personal data we must
                    erase. Where the answer is not settled we keep less rather than
                    more, and this page will say so when it changes.
                </p>
            </Section>
        </Shell>
    );
}
