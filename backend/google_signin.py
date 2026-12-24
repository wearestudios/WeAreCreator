"""Google's half of "Continue with Google". The only code that talks to it.

The authorisation-code flow, run by the server: the browser goes to Google and
comes back with a one-time code, and the server swaps that for an identity
using the client secret. No Google script runs on the site.

**Absent credentials is a supported state**, the Instagram shape: `configured`
is false and the button is not drawn.

**The ID token's signature is not checked, and that is the specification's own
rule** (OpenID Connect Core 3.1.3.7): it arrives directly from Google's token
endpoint over TLS, which is what proves who sent it. A token that came through
the browser could not be trusted this way, so none is ever accepted from it.
Everything the token *says* is still checked.
"""

from __future__ import annotations

import base64
import hashlib
import logging
import os
import time
from typing import Optional
from urllib.parse import urlencode

import httpx
import jwt

logger = logging.getLogger(__name__)

AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
ISSUERS = ("https://accounts.google.com", "accounts.google.com")
# Who they are and nothing else: no contacts, no mail, no calendar.
SCOPES = "openid email profile"
CLOCK_SKEW_SECONDS = 60


class GoogleSignInError(Exception):
    """Google did not give us an identity we can use."""


def _credentials() -> tuple:
    return (
        os.environ.get("GOOGLE_CLIENT_ID", "").strip(),
        os.environ.get("GOOGLE_CLIENT_SECRET", "").strip(),
    )


def configured() -> bool:
    return all(_credentials())


def authorize_url(*, redirect_uri: str, state: str, nonce: str, verifier: str) -> str:
    challenge = base64.urlsafe_b64encode(
        hashlib.sha256(verifier.encode("ascii")).digest()
    ).rstrip(b"=").decode("ascii")
    return f"{AUTHORIZE_URL}?" + urlencode(
        {
            "client_id": _credentials()[0],
            "redirect_uri": redirect_uri,
            "response_type": "code",
            "scope": SCOPES,
            "state": state,
            "nonce": nonce,
            "code_challenge": challenge,
            "code_challenge_method": "S256",
            # Somebody with a work and a personal account gets to pick.
            "prompt": "select_account",
        }
    )


def identity_from(claims: dict, *, nonce: str, now: Optional[float] = None) -> dict:
    """The person an ID token describes, or `GoogleSignInError`."""
    now = time.time() if now is None else now
    if claims.get("iss") not in ISSUERS:
        raise GoogleSignInError("unexpected issuer")
    if claims.get("aud") != _credentials()[0]:
        raise GoogleSignInError("issued for another application")
    if float(claims.get("exp") or 0) + CLOCK_SKEW_SECONDS < now:
        raise GoogleSignInError("expired")
    if not nonce or claims.get("nonce") != nonce:
        raise GoogleSignInError("nonce does not match")
    email = str(claims.get("email") or "").strip().lower()
    if not claims.get("sub") or not email or claims.get("email_verified") is not True:
        raise GoogleSignInError("no confirmed email address")
    return {
        "sub": str(claims["sub"]),
        "email": email,
        "name": str(claims.get("name") or "").strip()[:80],
        # Google runs the mailbox itself for gmail.com and for a Workspace
        # domain (`hd`). For any other address it confirmed the mailbox once,
        # when the Google account was made, and it may have changed hands.
        "authoritative": email.endswith("@gmail.com") or bool(claims.get("hd")),
    }


async def exchange_code(
    code: str, *, redirect_uri: str, verifier: str, nonce: str
) -> dict:
    client_id, client_secret = _credentials()
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(10.0)) as http:
            answer = await http.post(
                TOKEN_URL,
                data={
                    "code": code,
                    "client_id": client_id,
                    "client_secret": client_secret,
                    "redirect_uri": redirect_uri,
                    "grant_type": "authorization_code",
                    "code_verifier": verifier,
                },
            )
        body = answer.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise GoogleSignInError(f"token request failed: {type(exc).__name__}")
    if answer.status_code != 200:
        # The error word only ("invalid_client", "redirect_uri_mismatch"). The
        # rest of the body can quote the request back.
        word = body.get("error") if isinstance(body, dict) else None
        raise GoogleSignInError(f"token request refused: {word or answer.status_code}")
    try:
        claims = jwt.decode(body["id_token"], options={"verify_signature": False})
    except (KeyError, TypeError, jwt.PyJWTError):
        raise GoogleSignInError("no readable identity in the answer")
    return identity_from(claims, nonce=nonce)
