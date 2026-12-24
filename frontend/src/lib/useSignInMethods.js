import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import { inAppBrowser } from "@/lib/inAppBrowser";

const NONE = { whatsapp: false, google: false };

/**
 * Which doors this deployment has besides email and password.
 *
 * Neither until the server says otherwise, and neither if it never answers:
 * email and password always works, and a button that cannot do anything is a
 * dead end on the front door. Google is also withheld inside Instagram's and
 * Facebook's own browsers, because Google refuses to sign anybody in there.
 */
export default function useSignInMethods() {
    const [methods, setMethods] = useState(NONE);
    useEffect(() => {
        let live = true;
        api.get("/auth/methods")
            .then(
                ({ data }) =>
                    live &&
                    setMethods({
                        whatsapp: data?.whatsapp === true,
                        google: data?.google === true && !inAppBrowser(),
                    }),
            )
            .catch(() => {});
        return () => {
            live = false;
        };
    }, []);
    return methods;
}
