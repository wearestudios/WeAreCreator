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
            notifyError("The link couldn't be copied. Open the campaign and copy it there.");
        }
    };
    return [copied, copy];
}
