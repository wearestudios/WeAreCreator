"""Transactional email, through Resend, and the one place it is sent from.

Until this existed nothing in the product could send an email at all: every
message to a creator or a brand went over WhatsApp, which is why sign-up was
WhatsApp-only and why there was no password reset for anybody. A confirmation
link and a reset link both have to arrive in a mailbox, so they need a sender.

**Absent credentials is a supported state, exactly as it is for Instagram and
AiSensy.** `email_configured()` is false with no `RESEND_API_KEY`, and nothing
else is allowed to depend on it being on: registration and sign-in work
without it. What a send does then is the caller's decision, passed as
`simulate`: on a laptop the message is written to the log, link and all, which
is how the flow gets tested; anywhere else it is dropped, because a log line
holding a live reset link is a password sitting in a log.

**Nothing here raises.** A send returns an outcome; the caller decides. A
confirmation email that could not go out must not fail a registration — the
account is made, the person is signed in, and the banner in the app offers
them the send again. The one caller that cares whether delivery happened is
the one that has nothing else to offer, and it reads the returned mode.

**One sender, one `from`.** `EMAIL_FROM` is the whole address, because the
domain it is sent from is the domain verified at Resend and a second spelling
is a second thing to verify. It is read at call time, not frozen at import, so
a test can set it.
"""

from __future__ import annotations

import logging
import os
from html import escape as html_escape
from typing import Optional

import httpx

logger = logging.getLogger(__name__)

RESEND_ENDPOINT = "https://api.resend.com/emails"

# Long enough for a cold Resend connection on a slow dyno, short enough that a
# provider outage does not hold a registration request open. A failed send is
# recoverable here — the account exists and the banner offers another — so the
# right trade is to give up quickly.
SEND_TIMEOUT_SECONDS = 10.0

# The outcomes, named rather than a boolean, because "logged on a laptop",
# "nothing is configured here" and "the provider refused" are different things
# to go and fix, and only `SENT` means a person can expect an email.
SENT = "sent"
SIMULATED = "simulated"
UNCONFIGURED = "unconfigured"
FAILED = "failed"


def email_from() -> str:
    """The From header, e.g. `WeAre Creators <hello@creators.example>`.

    Deliberately not assembled from a name and a domain: Resend will only send
    from a domain somebody verified there, and the address that was verified is
    the fact worth storing. A default is given so a laptop is not a
    configuration error, and it is obviously not a real mailbox.
    """
    return (
        os.environ.get("EMAIL_FROM", "").strip()
        or "WeAre Creators <onboarding@resend.dev>"
    )


def email_reply_to() -> Optional[str]:
    """Where a reply should land, when it is not the From address.

    Worth setting: the From address is a no-reply sender on a verified domain,
    and somebody who has just failed to get into their account will reply to it
    regardless. An unset value sends no header at all rather than an empty one.
    """
    return os.environ.get("EMAIL_REPLY_TO", "").strip() or None


def email_configured() -> bool:
    """Whether a real email can be delivered from this process.

    The API key alone. `EMAIL_FROM` has a default and an unverified domain
    fails at Resend with a message naming the domain, which is a better error
    than one this function could invent.
    """
    return bool(os.environ.get("RESEND_API_KEY", "").strip())


async def send_email(
    *,
    to: str,
    subject: str,
    html: str,
    text: str,
    tag: str,
    simulate: bool = False,
) -> str:
    """Send one email. Returns one of the four outcomes; never raises.

    `tag` names what kind of message this is, for the log — not for Resend's
    tagging API, which wants a shape this does not need. The log line carries
    the tag and **never the body or the address**: the bodies carry single-use
    links that are, for their lifetime, as good as a password, and a log is a
    place personal data settles because nobody audits it. The one exception is
    `simulate`, which exists to print the body and is only passed where login
    codes are already printed.
    """
    api_key = os.environ.get("RESEND_API_KEY", "").strip()
    if not api_key:
        if not simulate:
            logger.error("RESEND_API_KEY is unset, so no %s email was sent.", tag)
            return UNCONFIGURED
        logger.warning(
            "EMAIL SIMULATION (RESEND_API_KEY is unset): %s to %s would have "
            "said:\n%s",
            tag,
            to,
            text,
        )
        return SIMULATED

    payload = {
        "from": email_from(),
        "to": [to],
        "subject": subject,
        "html": html,
        "text": text,
    }
    reply_to = email_reply_to()
    if reply_to:
        payload["reply_to"] = reply_to

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(SEND_TIMEOUT_SECONDS)) as http:
            resp = await http.post(
                RESEND_ENDPOINT,
                json=payload,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
            )
    except httpx.HTTPError as exc:
        logger.error("Resend request failed for %s: %s", tag, exc)
        return FAILED

    if 200 <= resp.status_code < 300:
        logger.info("Sent %s email", tag)
        return SENT

    # The body is Resend's own error and names the real cause — an unverified
    # domain, a From address on a domain this key cannot send from, a malformed
    # recipient. Truncated, because it is a provider's prose and not ours.
    logger.error(
        "Resend rejected %s: status=%s body=%s",
        tag,
        resp.status_code,
        resp.text[:400],
    )
    return FAILED


# --- The templates ---------------------------------------------------------
#
# Plain tables and inline styles, because an email client is not a browser:
# there is no stylesheet, no flexbox worth relying on and no custom font. The
# palette is the brand's two colours written literally, which is the one place
# in this codebase a hex literal is right — a CSS variable means nothing in
# Gmail.
#
# **Everything a person typed is escaped**, and the only such value here is
# their own name. A link is built by us and is never user input.

_NAVY = "#0B1A33"
_RED = "#C41E27"
_INK = "#1F2937"
_MUTED = "#5B6678"


def _layout(*, heading: str, body_html: str, button_label: str, button_url: str, footer: str) -> str:
    """One frame for every message, so three emails cannot drift apart."""
    return f"""<!doctype html>
<html><body style="margin:0;padding:0;background:#F6F4F1;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F6F4F1;padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border:1px solid #E3DED6;border-radius:12px;">
<tr><td style="padding:28px 28px 0 28px;">
<p style="margin:0;font:600 12px/1.4 Arial,Helvetica,sans-serif;letter-spacing:.14em;text-transform:uppercase;color:{_RED};">WeAre Creators</p>
<h1 style="margin:14px 0 0 0;font:600 24px/1.25 Georgia,'Times New Roman',serif;color:{_NAVY};">{heading}</h1>
</td></tr>
<tr><td style="padding:16px 28px 0 28px;font:400 15px/1.6 Arial,Helvetica,sans-serif;color:{_INK};">
{body_html}
</td></tr>
<tr><td style="padding:24px 28px 0 28px;">
<a href="{button_url}" style="display:inline-block;padding:13px 22px;background:{_NAVY};color:#FFFFFF;font:600 15px/1 Arial,Helvetica,sans-serif;text-decoration:none;border-radius:8px;">{button_label}</a>
</td></tr>
<tr><td style="padding:20px 28px 28px 28px;font:400 13px/1.6 Arial,Helvetica,sans-serif;color:{_MUTED};">
<p style="margin:0 0 10px 0;">Or paste this into your browser:<br><span style="word-break:break-all;color:{_NAVY};">{button_url}</span></p>
<p style="margin:0;">{footer}</p>
</td></tr>
</table>
</td></tr>
</table>
</body></html>"""


def verification_email(*, name: str, link: str, hours: int) -> tuple[str, str, str]:
    """(subject, html, text) for "confirm this is your address"."""
    subject = "Confirm your email for WeAre Creators"
    greeting = f"Hi {html_escape(name)}," if name else "Hi,"
    html = _layout(
        heading="Confirm your email address",
        body_html=(
            f"<p style='margin:0 0 12px 0;'>{greeting}</p>"
            "<p style='margin:0;'>Confirming your address is what lets you reset "
            "your own password later, and it is how we reach you about a brief.</p>"
        ),
        button_label="Confirm my email",
        button_url=link,
        footer=(
            f"This link works for {hours} hours. If you didn't create a WeAre "
            "Creators account, you can ignore this email."
        ),
    )
    text = (
        f"Hi{' ' + name if name else ''},\n\n"
        "Confirm your email address for WeAre Creators:\n\n"
        f"{link}\n\n"
        f"This link works for {hours} hours. If you didn't create an account, "
        "ignore this email."
    )
    return subject, html, text


def password_reset_email(*, name: str, link: str, minutes: int) -> tuple[str, str, str]:
    """(subject, html, text) for "set a new password"."""
    subject = "Reset your WeAre Creators password"
    greeting = f"Hi {html_escape(name)}," if name else "Hi,"
    html = _layout(
        heading="Set a new password",
        body_html=(
            f"<p style='margin:0 0 12px 0;'>{greeting}</p>"
            "<p style='margin:0;'>Somebody asked to reset the password on this "
            "account. Use the link below to choose a new one.</p>"
        ),
        button_label="Set a new password",
        button_url=link,
        footer=(
            f"This link works for {minutes} minutes and can only be used once. "
            "If you didn't ask for it, nothing has changed and you can ignore "
            "this email."
        ),
    )
    text = (
        f"Hi{' ' + name if name else ''},\n\n"
        "Set a new password for WeAre Creators:\n\n"
        f"{link}\n\n"
        f"This link works for {minutes} minutes and can only be used once. If "
        "you didn't ask for it, nothing has changed."
    )
    return subject, html, text


def staff_invite_email(*, name: str, link: str, hours: int) -> tuple[str, str, str]:
    """(subject, html, text) for "we made you an account, choose a password"."""
    subject = "Your WeAre Creators team account"
    greeting = f"Hi {html_escape(name)}," if name else "Hi,"
    within = f"{hours // 24} days" if hours >= 48 and hours % 24 == 0 else f"{hours} hours"
    html = _layout(
        heading="Choose your password",
        body_html=(
            f"<p style='margin:0 0 12px 0;'>{greeting}</p>"
            "<p style='margin:0;'>WeAre has set up a team account for you. "
            "Choose a password and you're in. After that you sign in with this "
            "email address.</p>"
        ),
        button_label="Choose my password",
        button_url=link,
        footer=(
            f"This link works for {within} and can only be used once. If it has "
            "run out, ask WeAre to send another. If you weren't expecting this, "
            "you can ignore it."
        ),
    )
    text = (
        f"Hi{' ' + name if name else ''},\n\n"
        "WeAre has set up a team account for you on WeAre Creators. Choose your "
        f"password here:\n\n{link}\n\n"
        f"This link works for {within} and can only be used once. If it has run "
        "out, ask WeAre to send another. If you weren't expecting this, you can "
        "ignore it."
    )
    return subject, html, text


def password_changed_email(*, name: str, link: str) -> tuple[str, str, str]:
    """(subject, html, text) for "your password was changed".

    **Sent on every password change, including the ones the person made on
    purpose.** The whole value is in the case where they did not: this is the
    only signal somebody gets that an account was taken over, and a notice that
    only arrives when we already suspect something is a notice that never
    arrives. Its button is the one thing that person needs, a new password.
    """
    subject = "Your WeAre Creators password was changed"
    greeting = f"Hi {html_escape(name)}," if name else "Hi,"
    html = _layout(
        heading="Your password was changed",
        body_html=(
            f"<p style='margin:0 0 12px 0;'>{greeting}</p>"
            "<p style='margin:0;'>The password on your WeAre Creators account "
            "has just been changed. If that was you, there is nothing to do.</p>"
        ),
        button_label="It wasn't me",
        button_url=link,
        footer=(
            "If it wasn't you, set a new password straight away. That signs "
            "everybody else out of the account."
        ),
    )
    text = (
        f"Hi{' ' + name if name else ''},\n\n"
        "The password on your WeAre Creators account has just been changed.\n\n"
        "If that was you, there is nothing to do. If it wasn't, reset your "
        f"password here straight away:\n\n{link}"
    )
    return subject, html, text
