import { useState } from "react";

import { notifyError } from "@/lib/feedback";

/** Copies a link and says so for two seconds. */
export default function useCopyLink(url) {
    const [copied, setCopied] = useState(false);
    const copy = async () => {
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            notifyError("Couldn't copy the link. Open the campaign and copy it by hand.");
        }
    };
    return [copied, copy];
}
