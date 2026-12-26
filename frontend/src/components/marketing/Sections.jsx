// The frame every public page renders in: the menu, the page, the footer.

import React from "react";

import MarketingNavbar from "@/components/marketing/MarketingNavbar";
import MarketingFooter from "@/components/marketing/MarketingFooter";
import { PageMeta } from "@/components/marketing/PageMeta";

export const PAGE_WIDTH = "mx-auto w-full max-w-[96rem] px-4 md:px-8";

export function MarketingPage({ testid, title, description, path, children }) {
    return (
        <div data-testid={testid} className="min-h-screen bg-background text-foreground">
            <PageMeta title={title} description={description} path={path} />
            <MarketingNavbar />
            <main className={`${PAGE_WIDTH} flex flex-col gap-12 md:gap-16`}>{children}</main>
            <MarketingFooter />
        </div>
    );
}
