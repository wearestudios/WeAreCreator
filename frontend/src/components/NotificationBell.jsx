import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
    Bell,
    CalendarCheck,
    Check,
    CircleAlert,
    Film,
    Mail,
    MessageCircle,
    Package,
    Wallet,
} from "lucide-react";
import { api } from "@/lib/api";
import {
    Popover,
    PopoverContent,
    PopoverTrigger,
} from "@/components/ui/popover";
import { IST } from "@/lib/time";

const formatWhen = (iso) => {
    if (!iso) return "";
    try {
        const then = new Date(iso);
        const mins = Math.round((Date.now() - then.getTime()) / 60000);
        if (mins < 1) return "just now";
        if (mins < 60) return `${mins}m ago`;
        if (mins < 24 * 60) return `${Math.round(mins / 60)}h ago`;
        return then.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: IST });
    } catch {
        return "";
    }
};

/** First match wins, read off the event's own name. */
const ICONS = [
    [/invite/, Mail],
    [/dispute|takedown|overdue|rejected|expiring|expired|cancel|no_show/, CircleAlert],
    [/payment|fee|budget|commercial/, Wallet],
    [/question|enquiry|broadcast/, MessageCircle],
    [/deliver(y|ed)|dispatch|received|address/, Package],
    [/slot|shoot/, CalendarCheck],
    [/draft|content|revision/, Film],
    [/verified|accepted|approved|closed|released|reinstated/, Check],
];

const iconFor = (event) => ICONS.find(([re]) => re.test(event || ""))?.[1] || Bell;

/**
 * Every state change now writes a notification. This is where a creator finds
 * out they were accepted, or that their slot moved, without refreshing a
 * dashboard and guessing.
 */
export const NotificationBell = ({ className }) => {
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    const [items, setItems] = useState(null);
    const [unread, setUnread] = useState(0);

    const load = useCallback(async () => {
        try {
            const { data } = await api.get("/notifications");
            setItems(data.notifications || []);
            setUnread(data.unread || 0);
        } catch {
            setItems([]);
        }
    }, []);

    useEffect(() => {
        load();
    }, [load]);

    const onOpenChange = async (v) => {
        setOpen(v);
        if (v) {
            await load();
            // **Opening the panel is the read receipt, so the badge clears on
            // the open rather than on the response.** It used to wait for the
            // round trip, which left the count sitting over an open panel of
            // notifications the reader is looking at — the one moment it is
            // certainly wrong. Rolled back if the write fails, because a
            // badge that lies in the other direction is worse.
            const had = unread;
            setUnread(0);
            try {
                await api.post("/notifications/read");
            } catch {
                setUnread(had);
            }
        }
    };

    const go = (n) => {
        setOpen(false);
        if (n.link) navigate(n.link);
    };

    return (
        <Popover open={open} onOpenChange={onOpenChange}>
            <PopoverTrigger asChild>
                <button
                    type="button"
                    data-testid="nav-notifications-btn"
                    aria-label={
                        unread > 0
                            ? `Notifications, ${unread} unread`
                            : "Notifications"
                    }
                    className={
                        className
                            ? `relative ${className}`
                            : "relative grid h-11 w-11 place-items-center rounded-full text-muted-foreground transition-colors duration-200 hover:bg-tint/5 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background md:h-9 md:w-9"
                    }
                >
                    <Bell className="h-4 w-4" />
                    {unread > 0 && (
                        <span
                            data-testid="nav-notifications-badge"
                            className="absolute right-0.5 top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-eyebrow font-semibold text-primary-foreground"
                        >
                            {unread > 9 ? "9+" : unread}
                        </span>
                    )}
                </button>
            </PopoverTrigger>
            <PopoverContent
                align="end"
                collisionPadding={12}
                data-testid="nav-notifications-panel"
                className="w-[min(24rem,calc(100vw-1.5rem))] rounded-xl border-border bg-background p-3"
            >
                <h2 className="px-2 pb-3 pt-1 text-body-lg font-semibold">What&apos;s new</h2>
                {items === null ? (
                    <div className="space-y-2" aria-hidden="true">
                        {[0, 1, 2].map((i) => (
                            <div key={i} className="h-20 rounded-lg bg-card" />
                        ))}
                    </div>
                ) : items.length === 0 ? (
                    <p
                        data-testid="nav-notifications-empty"
                        className="rounded-lg bg-card px-4 py-8 text-center text-meta text-muted-foreground"
                    >
                        Nothing yet. We tell you here when something moves.
                    </p>
                ) : (
                    <ul className="max-h-[min(28rem,65vh)] space-y-2 overflow-y-auto">
                        {items.map((n) => {
                            const Icon = iconFor(n.event);
                            return (
                                <li key={n.id}>
                                    <button
                                        type="button"
                                        onClick={() => go(n)}
                                        data-testid={`notification-${n.id}`}
                                        className="flex w-full items-start gap-3 rounded-lg bg-card p-3 text-left transition-colors duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                                    >
                                        <span
                                            className={`grid h-11 w-11 flex-none place-items-center rounded-md ${
                                                n.read
                                                    ? "bg-muted text-foreground"
                                                    : "bg-primary text-primary-foreground"
                                            }`}
                                        >
                                            <Icon aria-hidden="true" className="h-4 w-4" />
                                            {!n.read && <span className="sr-only">New</span>}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="flex items-baseline justify-between gap-3">
                                                <span className="text-body font-semibold">
                                                    {n.title}
                                                </span>
                                                <span className="flex-none text-label text-muted-foreground">
                                                    {formatWhen(n.created_at)}
                                                </span>
                                            </span>
                                            <span className="mt-0.5 block text-meta text-muted-foreground">
                                                {n.body}
                                            </span>
                                        </span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </PopoverContent>
        </Popover>
    );
};
