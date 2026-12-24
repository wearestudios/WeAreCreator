// A campaign's results dashboard, at two addresses off one component:
// `/brand/campaigns/:id/results` for the brand that ran it, and
// `/admin/campaigns/:id/results` inside the console for an admin looking at
// any campaign. The server decides who may read which campaign; this only
// supplies the chrome each audience already has around it.
import React from "react";
import { useParams } from "react-router-dom";

import AppPage from "@/components/app/AppPage";
import CampaignDashboard from "@/components/dashboard/CampaignDashboard";

export default function CampaignResults() {
    const { id } = useParams();
    return (
        <AppPage testid="brand-campaign-results">
            <CampaignDashboard
                campaignId={id}
                backTo={`/brand/campaigns/${id}/applicants`}
                backLabel="Back to the campaign"
            />
        </AppPage>
    );
}

/** Inside the console: no navbar, the console is the chrome. */
export function AdminCampaignResults() {
    const { id } = useParams();
    return (
        <CampaignDashboard
            campaignId={id}
            backTo={`/admin/campaigns/${id}`}
            backLabel="Back to the campaign"
        />
    );
}
