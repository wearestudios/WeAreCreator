import { useEffect, useState } from "react";

import { api } from "@/lib/api";

/**
 * Whether this deployment can send a WhatsApp code.
 *
 * False until the server says otherwise, and false if it never answers: email
 * and password always works, and a WhatsApp button that cannot send anything
 * is a dead end on the front door.
 */
export default function useWhatsappSignIn() {
    const [available, setAvailable] = useState(false);
    useEffect(() => {
        let live = true;
        api.get("/auth/methods")
            .then(({ data }) => live && setAvailable(data?.whatsapp === true))
            .catch(() => {});
        return () => {
            live = false;
        };
    }, []);
    return available;
}
