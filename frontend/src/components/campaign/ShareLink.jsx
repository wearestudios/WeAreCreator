// The link to send a creator, for whoever runs the campaign: a button that
// opens a small window with the address and Copy beside it.
//
// It was a full-width panel, and WeAre asked for a button instead. The page
// behind the link needs no account; applying does.
//
// **It is on every campaign, whatever its state.** Hiding it on a draft reads
// as the feature not existing, so the window says why the link does not open
// yet and turns Copy off.
import React from "react";
import { Check, Copy, Link2 } from "lucide-react";

import { shareUrlFor } from "@/components/ShareButton";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SHARE as IDS } from "@/constants/testIds";
import { canShare, shareCode, whyNoShareLink } from "@/lib/shareLink";
import useCopyLink from "@/lib/useCopyLink";
import { isPrivate } from "@/lib/visibility";

export default function ShareLink({ campaign, className = "" }) {
    const url = shareUrlFor(shareCode(campaign));
    const [copied, copy] = useCopyLink(url);
    const live = canShare(campaign);

    return (
        <Popover>
            <PopoverTrigger asChild>
                <Button
                    type="button"
                    variant="outline"
                    data-testid={IDS.open}
                    className={`rounded-full border-border bg-transparent hover:bg-tint/5 ${className}`}
                >
                    <Link2 className="mr-2 h-4 w-4" aria-hidden="true" />
                    Share link
                </Button>
            </PopoverTrigger>
            <PopoverContent
                align="start"
                collisionPadding={16}
                aria-label="Share link"
                data-testid={IDS.panel}
                className="w-[min(26rem,calc(100vw-2rem))]"
            >
                {/* An invite-only campaign never has a public page, so there
                    is no address to show. */}
                {!isPrivate(campaign) && (
                    <div className="flex items-center gap-2">
                        <input
                            readOnly
                            data-testid={IDS.url}
                            aria-label="Campaign link"
                            value={url}
                            onFocus={(e) => e.target.select()}
                            className={`h-11 min-w-0 flex-1 truncate rounded-md border border-input bg-background px-3 text-meta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                                live ? "" : "text-muted-foreground"
                            }`}
                        />
                        <Button
                            type="button"
                            data-testid={IDS.copy}
                            disabled={!live}
                            onClick={copy}
                            className="h-11 shrink-0 rounded-full px-4"
                        >
                            {copied ? (
                                <Check className="mr-2 h-4 w-4" aria-hidden="true" />
                            ) : (
                                <Copy className="mr-2 h-4 w-4" aria-hidden="true" />
                            )}
                            <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
                        </Button>
                    </div>
                )}
                {!live && (
                    <p
                        data-testid={IDS.unavailable}
                        className="mt-2 text-meta text-muted-foreground first:mt-0"
                    >
                        {whyNoShareLink(campaign)}
                    </p>
                )}
            </PopoverContent>
        </Popover>
    );
}
