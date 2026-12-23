// Test IDs for sharing a campaign: the button on cards and detail pages, and
// the link panel its owner copies from.

export const SHARE = {
	button: (id) => `share-campaign-${id}`,
	panel: "share-link-panel",
	url: "share-link-url",
	copy: "share-link-copy",
	row: (id) => `share-link-row-${id}`,
	unavailable: "share-link-unavailable",
};

// The campaign's status bar.
export const CAMPAIGN_STATUS = {
	bar: "campaign-status-bar",
	step: (key) => `campaign-status-step-${key}`,
};
