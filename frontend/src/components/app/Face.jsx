// A person in a list.
import React from "react";

import { mediaUrl } from "@/lib/api";

/** A person's photo, or their first letter where there is none. */
const Face = ({ name, url, className = "h-12 w-12" }) => (
    <span
        aria-hidden="true"
        className={`relative grid flex-none place-items-center overflow-hidden rounded-full bg-muted text-body font-semibold ${className}`}
    >
        {(name || "?").trim().charAt(0).toUpperCase()}
        {url && (
            <img
                src={mediaUrl(url)}
                alt=""
                loading="lazy"
                className="absolute inset-0 h-full w-full object-cover"
            />
        )}
    </span>
);

export default Face;
