// Mirrors the server's `BusinessType`. A value not in this list is a 422.
export const BUSINESS_TYPE_OPTIONS = [
    { value: "sole_proprietorship", label: "Sole proprietorship" },
    { value: "partnership", label: "Partnership" },
    { value: "llp", label: "LLP" },
    { value: "private_limited", label: "Private limited" },
    { value: "public_limited", label: "Public limited" },
    { value: "trust", label: "Trust" },
    { value: "society", label: "Society" },
    { value: "other", label: "Other" },
];

/** The readable name; a value nobody listed reads as itself, without underscores. */
export const businessTypeLabel = (value) =>
    BUSINESS_TYPE_OPTIONS.find((o) => o.value === value)?.label ||
    String(value || "").replace(/_/g, " ");
