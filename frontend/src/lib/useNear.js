import { useEffect, useRef, useState } from "react";

/**
 * True once the element is within `margin` of the screen, and true from then
 * on. For a section that fetches: a visitor who never scrolls to it never pays
 * for the request.
 *
 * With no IntersectionObserver it is true at once. A section that fetches
 * early is better than one that never does.
 */
export default function useNear(margin = "600px") {
    const ref = useRef(null);
    const [near, setNear] = useState(false);

    useEffect(() => {
        const node = ref.current;
        if (!node) return undefined;
        if (typeof IntersectionObserver === "undefined") {
            setNear(true);
            return undefined;
        }
        const observer = new IntersectionObserver(
            (entries) => {
                if (entries.some((e) => e.isIntersecting)) {
                    setNear(true);
                    observer.disconnect();
                }
            },
            { rootMargin: margin },
        );
        observer.observe(node);
        return () => observer.disconnect();
    }, [margin]);

    return [ref, near];
}
