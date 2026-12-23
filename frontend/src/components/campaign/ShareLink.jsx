// The link to send a creator, for whoever runs the campaign.
//
// The share button existed on the creator's feed and brief only, so the people
// who actually send a campaign out had nothing to copy. This shows the address
// itself rather than only a button: somebody about to paste it into WhatsApp
// wants to see what they are pasting.
//
// The page behind it needs no account; applying does.
import React, { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";

import { shareUrlFor } from "@/components/ShareButton";
import { Button } from "@/components/ui/button";
import { SHARE as IDS } from "@/constants/testIds";
import { notifyError } from "@/lib/feedback";
import { canShare, shareCode, whyNoShareLink } from "@/lib/shareLink";

export default function ShareLink({ campaign, className = "" }) {
    const [copied, setCopied] = useState(false);

    if (!canShare(campaign)) {
        const why = whyNoShareLink(campaign);
        return why ? (
            <p
                data-testid={IDS.unavailable}
                className={`text-meta text-muted-foreground ${className}`}
            >
                {why}
            </p>
        ) : null;
    }

    const url = shareUrlFor(shareCode(campaign));

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            notifyError("Couldn't copy the link. Select it and copy it by hand.");
        }
    };

    return (
        <section
            data-testid={IDS.panel}
            className={`rounded-lg border border-border bg-card p-card-sm ${className}`}
        >
            <p className="text-label text-foreground">Share link</p>
            <p className="mt-1 text-meta text-muted-foreground">
                Anyone can read the brief. They sign up as a creator to apply.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
                <code
                    data-testid={IDS.url}
                    className="min-w-0 flex-1 basis-64 select-all break-all rounded-md border border-input bg-background px-3 py-2.5 font-sans text-meta"
                >
                    {url}
                </code>
                <Button
                    type="button"
                    data-testid={IDS.copy}
                    onClick={copy}
                    className="h-11 rounded-full bg-primary px-5 text-primary-foreground hover:bg-primary-hover"
                >
                    {copied ? (
                        <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                    ) : (
                        <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
                    )}
                    <span aria-live="polite">{copied ? "Link copied" : "Copy link"}</span>
                </Button>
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
            </div>
        </section>
    );
}
