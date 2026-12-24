// Test IDs for the single-application screen, which the admin and the brand
// both open at their own routes off one component. Naming follows the
// directive in ./auth.js.

export const RATINGS = {
	panel: 'rating-panel',
	stars: 'rating-stars',
	star: (n) => `rating-star-${n}`,
	note: 'rating-note',
	submit: 'rating-submit',
	existing: 'rating-existing',
};

// Reliability, and the shortfall a partial delivery leaves.
export const RELIABILITY = {
	badge: (id) => `reliability-badge-${id}`,
	panel: 'reliability-panel',
};

export const SHORTFALL = {
	block: (id) => `shortfall-${id}`,
	dialog: 'partial-dialog',
	count: (type) => `partial-count-${type}`,
	amount: 'partial-amount',
	note: 'partial-note',
	submit: 'partial-submit',
	open: 'partial-open',
	suggestion: 'partial-suggestion',
};

export const APPLICATION = {
	// How long it has been in its current state, and whether that is too long.
	ageing: 'application-ageing',
	page: 'application-page',
	// The eight-stage process flow, on all three views of one application.
	process: 'application-process',
	processStage: (key) => `application-process-stage-${key}`,
	processToggle: 'application-process-toggle',
	processNext: 'application-process-next',
	processOwner: 'application-process-owner',
	processBanner: 'application-process-banner',

	// The booking handshake, offered to whoever runs the campaign.
	confirmSlot: 'application-confirm-slot',
	declineSlot: 'application-decline-slot',
	slotPending: 'application-slot-pending',
	declineSlotReason: 'application-decline-slot-reason',
	declineSlotSubmit: 'application-decline-slot-submit',
	// A step WeAre took on the creator's behalf, said on every view of the
	// application rather than only in the audit log.
	onBehalf: 'application-on-behalf',

	// The record's readable name, on every view of it.
	reference: 'application-reference',
	creatorReference: 'application-creator-reference',

	creator: 'application-creator',
	campaign: 'application-campaign',
	// The way out to the two things this application is about. Both are
	// present on every console; only the destination differs.
	campaignLink: 'application-campaign-link',
	brandLink: 'application-brand-link',

	commercial: 'application-commercial',
	commercialQuoted: 'application-commercial-quoted',
	commercialAgreed: 'application-commercial-agreed',
	commercialType: 'application-commercial-type',
	amountInput: 'application-amount-input',
	amountLocked: 'application-amount-locked',
	amountBarter: 'application-amount-barter',
	amountError: 'application-amount-error',

	actions: 'application-actions',
	posts: 'application-posts',
	approveProfile: 'application-approve-profile',
	accept: 'application-accept',
	decline: 'application-decline',

	// Reviewing the delivery. `can_review_content` and `can_accept_partial`
	// shipped on this payload with nothing rendering either, so an admin
	// could open an application waiting on review and had no way to answer it.
	review: 'application-review',
	approveContent: 'application-approve-content',
	requestChanges: 'application-request-changes',
	acceptPartial: 'application-accept-partial',
	changesReason: 'application-changes-reason',
	changesSubmit: 'application-changes-submit',
	agreeCommercial: 'application-agree-commercial',
	advance: 'application-advance',
};
