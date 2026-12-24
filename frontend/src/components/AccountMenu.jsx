import React from "react";
import { Link } from "react-router-dom";
import { KeyRound, LogOut } from "lucide-react";

import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EMAIL_AUTH, NAV } from "@/constants/testIds";
import { cn } from "@/lib/utils";

const ITEM = "min-h-[2.75rem] gap-3 rounded-md px-3 text-body";

/**
 * The round initial at the end of a brand's or a campaign manager's bar.
 *
 * Everything that is about the account rather than the day's work: whose it
 * is, the few pages passed in as `links`, the password and the way out.
 */
export default function AccountMenu({ user, links = [], onLogout, className }) {
    const initial = (user?.name || user?.email || "?").trim()[0]?.toUpperCase() || "?";
    return (
        <DropdownMenu>
            <DropdownMenuTrigger
                data-testid={NAV.avatarButton}
                aria-label="Your account"
                className={cn("text-body font-semibold", className)}
            >
                {initial}
            </DropdownMenuTrigger>
            <DropdownMenuContent
                align="end"
                sideOffset={8}
                data-testid={NAV.avatarMenu}
                className="w-64 rounded-lg p-1.5"
            >
                <DropdownMenuLabel className="px-3 py-2.5 font-normal">
                    <span className="block truncate text-body font-semibold">
                        {user?.name || "Your account"}
                    </span>
                    {/* Accounts made over WhatsApp have no email. */}
                    <span className="mt-0.5 block truncate text-meta text-muted-foreground">
                        {user?.email || user?.phone}
                    </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {links.map(({ to, label, testId, icon: Icon }) => (
                    <DropdownMenuItem key={to} asChild className={ITEM}>
                        <Link to={to} data-testid={testId}>
                            <Icon className="h-4 w-4" aria-hidden="true" />
                            {label}
                        </Link>
                    </DropdownMenuItem>
                ))}
                {user?.has_password && (
                    <DropdownMenuItem asChild className={ITEM}>
                        <Link to="/account/password" data-testid={EMAIL_AUTH.changeLink}>
                            <KeyRound className="h-4 w-4" aria-hidden="true" />
                            Change password
                        </Link>
                    </DropdownMenuItem>
                )}
                <DropdownMenuItem
                    data-testid="nav-logout-btn"
                    onSelect={onLogout}
                    className={ITEM}
                >
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Log out
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
