// The link to send a creator, for whoever runs the campaign.
//
// The share button existed on the creator's feed and brief only, so the people
// who actually send a campaign out had nothing to copy. This shows the address
// itself rather than only a button: somebody about to paste it into WhatsApp
// wants to see what they are pasting.
//
// The page behind it needs no account; applying does.
//
// **It is on every campaign, whatever its state.** It used to shrink to one
// grey line on a draft and to nothing on a finished campaign, which reads as
// the feature not existing. A link that does not open yet is shown with its
// copy button off, the reason, and (through `action`) the button that fixes it.
import React from "react";
import { Check, Copy, ExternalLink } from "lucide-react";

import { shareUrlFor } from "@/components/ShareButton";
import { Button } from "@/components/ui/button";
import { SHARE as IDS } from "@/constants/testIds";
import { canShare, shareCode, whyNoShareLink } from "@/lib/shareLink";
import useCopyLink from "@/lib/useCopyLink";
import { isPrivate } from "@/lib/visibility";

export default function ShareLink({ campaign, action = null, className = "" }) {
    const url = shareUrlFor(shareCode(campaign));
    const [copied, copy] = useCopyLink(url);
    const live = canShare(campaign);

    return (
        <section
            data-testid={IDS.panel}
            className={`rounded-lg border border-border bg-card p-card-sm ${className}`}
        >
            <p className="text-label text-foreground">Share link</p>
            <p
                data-testid={live ? undefined : IDS.unavailable}
                className="mt-1 text-meta text-muted-foreground"
            >
                {live
                    ? "Anyone can read the brief. They sign up as a creator to apply."
                    : whyNoShareLink(campaign)}
            </p>
            {/* An invite-only campaign never has a public page, so there is
                no address to show. */}
            {!isPrivate(campaign) && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                    <code
                        data-testid={IDS.url}
                        className={`min-w-0 flex-1 basis-64 break-all rounded-md border border-input bg-background px-3 py-2.5 font-sans text-meta ${
                            live ? "select-all" : "select-none text-muted-foreground"
                        }`}
                    >
                        {url}
                    </code>
                    {action}
                    <Button
                        type="button"
                        variant={live ? "default" : "outline"}
                        data-testid={IDS.copy}
                        disabled={!live}
                        onClick={copy}
                        className="h-11 rounded-full px-5"
                    >
                        {copied ? (
                            <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                        ) : (
                            <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
                        )}
                        <span aria-live="polite">{copied ? "Link copied" : "Copy link"}</span>
                    </Button>
                    {live && (
                        <Button
                            asChild
                            variant="outline"
                            className="h-11 rounded-full border-input bg-transparent hover:bg-muted"
                        >
                            {/* A plain anchor: the page is the server's, and a router
                                link to it is swallowed by the app's catch-all. */}
                            <a href={url} target="_blank" rel="noreferrer">
                                <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
                                Open page
                            </a>
                        </Button>
                    )}
                </div>
            )}
        </section>
    );
}
