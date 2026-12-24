// Apart from `FieldCard`, so the sign-in page does not download a menu it never draws.
import React from "react";

import { CARD } from "@/components/admin/console/FieldCard";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

/** The same card around a Radix select, which is a button and not an input. */
export const SelectCard = ({
    label,
    value,
    onChange,
    options,
    placeholder,
    testid,
    optionTestid,
    disabled,
    className = "",
}) => (
    <div className={`${CARD} ${className}`}>
        <span aria-hidden className="block text-meta text-muted-foreground">
            {label}
        </span>
        <Select value={value} onValueChange={onChange} disabled={disabled}>
            <SelectTrigger
                aria-label={label}
                data-testid={testid}
                className="mt-0.5 h-auto border-0 bg-transparent p-0 text-[1.125rem] font-medium md:text-[1.125rem] disabled:opacity-100 focus-visible:!outline-none focus-visible:ring-0 focus-visible:ring-offset-0"
            >
                <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent className="max-h-72 rounded-md border-border bg-card">
                {options.map((o) => (
                    <SelectItem
                        key={o.value}
                        value={o.value}
                        data-testid={optionTestid?.(o.value)}
                        className="text-body"
                    >
                        {o.label}
                    </SelectItem>
                ))}
            </SelectContent>
        </Select>
    </div>
);
