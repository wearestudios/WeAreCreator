// Test IDs for the creator's home. Naming follows the directive in ./auth.js
// (keys camelCase, values kebab-case `<feature>-<element>[-<qualifier>]`).
//
// Anything that identifies one collaboration, campaign or slot carries its id,
// so these are exported as builder functions rather than strings — a creator
// with six live collaborations needs six addressable cards.

export const CREATOR_HOME = {
	page: 'dashboard-page',
	error: 'dashboard-error',
	skeleton: 'creator-home-skeleton',
	focus: 'creator-home-focus',
	focusAction: 'creator-home-focus-action',
	briefsTile: 'creator-home-briefs',
	quickTime: (at) => `creator-home-time-${at}`,
	moreTimes: 'creator-home-more-times',
	recommended: 'creator-home-recommended',
	recommendedCard: (id) => `creator-home-recommended-${id}`,
	needs: 'creator-home-needs',
	need: (key) => `creator-home-need-${key}`,
};

// "My work": everything a creator has on, in three lists.
export const CREATOR_WORK = {
	page: 'creator-work-page',
	tabs: 'creator-work-tabs',
	tab: (v) => `creator-work-tab-${v}`,
	more: (id) => `creator-work-more-${id}`,
	steps: (id) => `creator-work-steps-${id}`,
};

export const CREATOR_PAYMENTS = {
	page: 'creator-payments-page',
	method: 'creator-payments-method',
};

export const CREATOR_HERO = {
	section: 'creator-header',
	photo: 'creator-profile-image',
	monogram: 'creator-profile-monogram',
	name: 'creator-name-heading',
	handle: 'creator-ig-handle',
	handleEmpty: 'creator-ig-handle-empty',
	badge: (status) => `verification-badge-${status}`,
	followers: 'stat-followers',
	followersNote: 'stat-source-note',
	followersVerified: 'stat-source-verified',
	lifetime: 'creator-stat-lifetime',
	completed: 'creator-stat-completed',
	pending: 'creator-stat-pending',
	editProfile: 'header-edit-profile',
	browse: 'header-browse-campaigns',
};

export const CREATOR_COMPLETENESS = {
	section: 'creator-completeness-section',
	ring: 'creator-completeness-ring',
	percent: 'creator-completeness-percent',
	list: 'creator-completeness-list',
	item: (field) => `creator-completeness-missing-${field}`,
	cta: 'creator-completeness-cta',
};

export const CREATOR_ACTIVE = {
	moves: (id) => `creator-active-moves-${id}`,
	rescheduleReason: (id) => `creator-active-reschedule-reason-${id}`,
	cancelBlocked: (id) => `creator-active-cancel-blocked-${id}`,
	section: 'creator-active-section',
	empty: 'creator-active-empty',
	list: 'creator-active-list',
	count: 'creator-active-count',
	card: (id) => `creator-active-card-${id}`,
	title: (id) => `creator-active-title-${id}`,
	amount: (id) => `creator-active-amount-${id}`,
	tracker: (id) => `creator-active-tracker-${id}`,
	stage: (id, key) => `creator-active-stage-${id}-${key}`,
	nextAction: (id) => `creator-active-next-${id}`,
	manager: (id) => `creator-active-manager-${id}`,
	call: (id) => `creator-active-call-${id}`,
	venue: (id) => `creator-active-venue-${id}`,
	slotTime: (id) => `creator-active-slot-${id}`,
	primary: (id) => `creator-active-action-${id}`,
	cancelSlot: (id) => `creator-active-cancel-slot-${id}`,
	// A step WeAre took for them, as an audited override. Rendered on their
	// own card so a booking they did not make never reads as one they did.
	onBehalf: (id) => `creator-active-on-behalf-${id}`,
	// What arrived short of the brief, with the runner's note on why it was
	// accepted anyway — only on a partial acceptance.
	shortfall: (id) => `creator-active-shortfall-${id}`,
};

export const CREATOR_SLOT_PICKER = {
	dialog: 'creator-slot-dialog',
	declined: 'creator-slot-declined',
	skeleton: 'creator-slot-skeleton',
	error: 'creator-slot-error',
	empty: 'creator-slot-empty',
	// Keyed by the IST calendar day, `2026-12-30`.
	days: 'creator-slot-days',
	day: (key) => `creator-slot-day-${key}`,
	list: 'creator-slot-list',
	option: (id) => `creator-slot-option-${id}`,
	spots: (id) => `creator-slot-spots-${id}`,
	// Keyed by epoch milliseconds — an ISO string would put colons and
	// dots in the id and break the kebab-case rule.
	time: (epochMs) => `creator-slot-time-${epochMs}`,
	confirm: 'creator-slot-confirm',
};

export const CREATOR_SUGGESTED = {
	section: 'creator-suggested-section',
	grid: 'creator-suggested-grid',
	empty: 'creator-suggested-empty',
	count: 'creator-suggested-count',
	tile: (id) => `creator-suggested-tile-${id}`,
	reason: (id) => `creator-suggested-reason-${id}`,
	budget: (id) => `creator-suggested-budget-${id}`,
	apply: (id) => `creator-suggested-apply-${id}`,
};

export const CREATOR_APPLICATIONS = {
	ageing: (id) => `creator-application-ageing-${id}`,
	withdraw: (id) => `creator-application-withdraw-${id}`,
	withdrawDialog: 'creator-withdraw-dialog',
	withdrawReason: 'creator-withdraw-reason',
	withdrawError: 'creator-withdraw-error',
	withdrawSubmit: 'creator-withdraw-submit',
	withdrawCancel: 'creator-withdraw-cancel',
	section: 'applications-section',
	empty: 'applications-empty',
	browse: 'applications-browse-link',
	list: 'creator-applications-list',
	count: 'creator-applications-count',
	row: (id) => `application-row-${id}`,
	state: (id) => `creator-application-state-${id}`,
	amount: (id) => `creator-application-amount-${id}`,
	note: (id) => `creator-application-note-${id}`,
	declinedList: 'creator-declined-list',
	declinedRow: (id) => `creator-declined-row-${id}`,
	declinedBrowse: 'creator-declined-browse',

	// Invitations. Being asked and asking are the same conversation, so they
	// live in the same view — an invitation that lives only in a WhatsApp
	// message is one a creator cannot find again.
	invitationList: 'creator-invitations-list',
	invitation: (id) => `creator-invitation-${id}`,
	invitationAccept: (id) => `creator-invitation-accept-${id}`,
	invitationDecline: (id) => `creator-invitation-decline-${id}`,
	invitationNote: (id) => `creator-invitation-note-${id}`,
	invitationDialog: 'creator-invitation-dialog',
	invitationRate: 'creator-invitation-rate',
	invitationPitch: 'creator-invitation-pitch',
	invitationSubmit: 'creator-invitation-submit',
};

export const CREATOR_EARNINGS = {
	section: 'payments-section',
	empty: 'payments-empty',
	list: 'creator-earnings-list',
	paidTotal: 'creator-earnings-paid-total',
	pendingTotal: 'creator-earnings-pending-total',
	row: (id) => `payment-row-${id}`,
	rowAmount: (id) => `creator-earnings-amount-${id}`,
	rowState: (id) => `creator-earnings-state-${id}`,
};

export const CREATOR_SUBMIT_CONTENT = {
	open: (id) => `submit-content-btn-${id}`,
	dialog: 'submit-content-dialog',
	url: 'submit-content-url-input',
	urlAt: (i) => `submit-content-url-input-${i}`,
	remove: (i) => `submit-content-remove-${i}`,
	add: 'submit-content-add-url',
	error: 'submit-content-error',
	submit: 'submit-content-submit',
	cancel: 'submit-content-cancel',
};

// The profile builder. Signup asks for a name and a number, so everything else
// lives here — filled in over as many sittings as it takes. Ids that shipped
// with the old single-shot onboarding form keep their exact values, so tests
// written against them still find the same control.
export const CREATOR_ONBOARDING = {
	facebook: 'creator-onboarding-facebook',
	about: 'creator-onboarding-about',
	page: 'creator-onboarding-page',
	skeleton: 'onboarding-skeleton',
	error: 'onboarding-error',
	ring: 'onboarding-completeness-ring',
	percent: 'onboarding-completeness-percent',
	missing: 'onboarding-completeness-missing',
	missingItem: (field) => `onboarding-missing-${field}`,
	section: (key) => `onboarding-section-${key}`,

	name: 'onboarding-name-input',
	email: 'onboarding-email-input',
	city: 'onboarding-city-input',
	address: 'onboarding-address-input',
	fullAddress: 'onboarding-full-address-input',

	genres: 'onboarding-genres-editor',
	genresInput: 'onboarding-genres-input',
	genreChip: (value) => `genre-chip-${value}`,
	genreSuggest: (value) => `genre-suggest-${value}`,

	niches: 'onboarding-niches-editor',
	nichesInput: 'onboarding-niches-input',
	nicheChip: (value) => `niche-chip-${value}`,
	nicheSuggest: (value) => `niche-suggest-${value}`,
	nichesCopy: 'onboarding-niches-same-btn',

	platform: (value) => `onboarding-platform-${value}`,
	igHandle: 'onboarding-ig-handle-input',
	igUrl: 'onboarding-ig-url-input',
	youtube: 'onboarding-youtube-input',

	baseRate: 'onboarding-base-rate-input',
	followers: 'onboarding-followers-input',

	// Consent to being featured on the homepage. Off unless the creator says
	// otherwise, and reachable from both the builder and the read-only
	// profile — a consent control somebody can only find once is one they
	// cannot withdraw.
	homepageOptIn: 'onboarding-homepage-opt-in',

	photoPreview: 'onboarding-photo-preview',
	photoInput: 'onboarding-photo-input',
	photoUpload: 'onboarding-photo-upload-btn',
	photoRemove: 'onboarding-photo-remove-btn',
	photoError: 'onboarding-photo-error',

	upi: 'onboarding-upi-input',
	payoutName: 'onboarding-payout-name-input',
	pan: 'onboarding-pan-input',
	payoutMethod: (value) => `onboarding-payout-method-${value}`,
	payoutAccount: 'onboarding-payout-account-input',
	payoutIfsc: 'onboarding-payout-ifsc-input',
	gstin: 'onboarding-gstin-input',

	save: 'onboarding-save-btn',
	submit: 'onboarding-submit-btn',
	submitBlocked: 'onboarding-submit-blocked',
	later: 'onboarding-later-link',
	statusNote: 'onboarding-status-note',
};

// The Instagram connection. Official stats via "Instagram API with Instagram
// Login" — the connect button, its disabled state while the Meta app is in
// review, and the guidance for creators still on a personal account.
export const CREATOR_INSTAGRAM = {
	card: 'creator-instagram-card',
	skeleton: 'creator-instagram-skeleton',
	status: 'creator-instagram-status',
	connect: 'creator-instagram-connect',
	unavailable: 'creator-instagram-unavailable',
	username: 'creator-instagram-username',
	badge: 'creator-instagram-verified-badge',
	stat: (key) => `creator-instagram-stat-${key}`,
	updated: 'creator-instagram-updated',
	refresh: 'creator-instagram-refresh',
	disconnect: 'creator-instagram-disconnect',
	stale: 'creator-instagram-stale',
	reconnect: 'creator-instagram-reconnect',
	error: 'creator-instagram-error',
	notProfessional: 'creator-instagram-not-professional',
	scopes: 'creator-instagram-scopes',
};

export const CREATOR_INSTAGRAM_CALLBACK = {
	page: 'creator-instagram-callback-page',
	working: 'creator-instagram-callback-working',
	success: 'creator-instagram-callback-success',
	error: 'creator-instagram-callback-error',
	notProfessional: 'creator-instagram-callback-not-professional',
	retry: 'creator-instagram-callback-retry',
	back: 'creator-instagram-callback-back',
};

// Finished work: the completed collaborations, barter included.
export const CREATOR_FINISHED = {
	section: 'creator-finished',
	empty: 'creator-finished-empty',
	row: (id) => `creator-finished-row-${id}`,
	state: (id) => `creator-finished-state-${id}`,
};

// What the creator sent as a draft, on their own card.
export const CREATOR_DRAFT_SUMMARY = {
	block: (id) => `creator-draft-summary-${id}`,
};

// Held pitches that came off the table, with why.
export const HELD_RESOLVED = {
	panel: 'held-resolved',
	row: (id) => `held-resolved-row-${id}`,
};

// The account-level block, said on the home page.
export const CREATOR_BLOCK = {
	banner: 'creator-block-banner',
	recheckFields: 'creator-recheck-fields',
};
