// Test IDs for the campaign manager interface. Naming follows the directive in
// ./auth.js (keys camelCase, values kebab-case `<feature>-<element>`).
//
// Row-scoped ids are builder functions, so a test can target one creator on a
// roster of forty.

export const MANAGER_HOME = {
	calendar: 'manager-home-calendar',
	page: 'manager-home-page',
	listPage: 'manager-campaigns-page',
	listTab: (key) => `manager-campaigns-tab-${key}`,
	heading: 'manager-home-heading',
	refresh: 'manager-home-refresh',
	skeleton: 'manager-home-skeleton',
	empty: 'manager-home-empty',
	list: 'manager-home-list',
	card: (id) => `manager-campaign-card-${id}`,
	cardType: (id) => `manager-campaign-type-${id}`,
	cardWhen: (id) => `manager-campaign-when-${id}`,
	cardSlots: (id) => `manager-campaign-slots-${id}`,
	cardCreators: (id) => `manager-campaign-creators-${id}`,

	// Today, and what is wrong today. Grouped ids rather than one flat list,
	// because "is the today section on screen" and "is this campaign in it"
	// are different questions a test wants to ask separately.
	todaySection: 'manager-home-today',
	todayCount: 'manager-home-today-count',
	todayEmpty: 'manager-home-today-empty',
	upcomingSection: 'manager-home-upcoming',

	// The two bands above the list. Keyed apart from the cards because "is the
	// day's figure right" and "is this campaign in the list" are different
	// questions a test wants to ask separately.
	dayBand: 'manager-home-day',
	dayFigure: (k) => `manager-home-day-${k}`,
	awaitingBand: 'manager-home-awaiting',
	awaitingRow: (k) => `manager-home-awaiting-row-${k}`,
	awaitingClear: 'manager-home-nothing-waiting',
	waitingChip: 'manager-home-waiting-chip',
	waitingClear: 'manager-home-waiting-clear',
	waitingNone: 'manager-home-waiting-none',
	bandsSkeleton: 'manager-home-bands-skeleton',
	upcomingEmpty: 'manager-home-upcoming-empty',
	pastSection: 'manager-home-past',
	pastToggle: 'manager-home-past-toggle',
	attention: 'manager-home-attention',
	attentionItem: (id, key) => `manager-attention-${id}-${key}`,
	cardAttention: (id) => `manager-campaign-attention-${id}`,
	cardToday: (id) => `manager-campaign-today-${id}`,
	cardOpen: (id) => `manager-campaign-open-${id}`,
	cardDayOf: (id) => `manager-campaign-day-of-${id}`,
	cardCall: (id) => `manager-campaign-call-${id}`,
	error: 'manager-home-error',
};

// The offline queue's one visible surface.
export const MANAGER_QUEUE = {
	banner: 'manager-queue-banner',
	message: 'manager-queue-message',
	retry: 'manager-queue-retry',
};

export const MANAGER_CAMPAIGN = {
	page: 'manager-campaign-page',
	skeleton: 'manager-campaign-skeleton',
	back: 'manager-campaign-back',
	error: 'manager-campaign-error',
	tab: (key) => `manager-tab-${key}`,
	dayOfToggle: 'manager-day-of-toggle',
	broadcastOpen: 'manager-broadcast-open',
	daysheet: 'manager-daysheet-download',
};

export const MANAGER_ROSTER = {
	section: 'manager-roster-section',
	skeleton: 'manager-roster-skeleton',
	empty: 'manager-roster-empty',
	list: 'manager-roster-list',
	counts: 'manager-roster-counts',
	row: (id) => `manager-roster-row-${id}`,
	rowName: (id) => `manager-roster-name-${id}`,
	rowHandle: (id) => `manager-roster-handle-${id}`,
	rowCancelReason: (id) => `manager-roster-cancel-reason-${id}`,
	rowRescheduleReason: (id) => `manager-roster-reschedule-reason-${id}`,
	rowTime: (id) => `manager-roster-time-${id}`,
	rowCall: (id) => `manager-roster-call-${id}`,
	rowStatus: (id) => `manager-roster-status-${id}`,
	rowOpen: (id) => `manager-roster-open-${id}`,
	rowPending: (id) => `manager-roster-pending-${id}`,
	// The seat was booked by WeAre for the creator, not by the creator. The
	// person at the door reads this before ringing them.
	rowOnBehalf: (id) => `manager-roster-on-behalf-${id}`,
	rowPerformance: (id) => `manager-roster-performance-${id}`,
};

// The second half of the booking handshake, where the person holding the
// venue's diary answers it.
export const MANAGER_SLOT_ANSWER = {
	band: 'manager-slot-answer-band',
	row: (id) => `manager-slot-answer-row-${id}`,
	confirm: (id) => `manager-slot-answer-confirm-${id}`,
	decline: (id) => `manager-slot-answer-decline-${id}`,
	sheet: 'manager-slot-answer-sheet',
	reason: 'manager-slot-answer-reason',
	error: 'manager-slot-answer-error',
	submit: 'manager-slot-answer-submit',
	cancel: 'manager-slot-answer-cancel',
};

// What the shoot is actually for — the brief and the counted deliverables.
export const MANAGER_BRIEF = {
	section: 'manager-brief-section',
	text: 'manager-brief-text',
	deliverables: 'manager-brief-deliverables',
	fee: 'manager-brief-fee',
	empty: 'manager-brief-empty',
};

// Recording what the published work did, days after the shoot.
export const MANAGER_PERFORMANCE = {
	sheet: 'manager-performance-sheet',
	field: (key) => `manager-performance-${key}`,
	note: 'manager-performance-note',
	error: 'manager-performance-error',
	submit: 'manager-performance-submit',
	cancel: 'manager-performance-cancel',
};

export const MANAGER_SLOTS = {
	section: 'manager-slots-section',
	skeleton: 'manager-slots-skeleton',
	empty: 'manager-slots-empty',
	list: 'manager-slots-list',
	add: 'manager-slot-add',
	row: (id) => `manager-slot-row-${id}`,
	rowFill: (id) => `manager-slot-fill-${id}`,
	rowEdit: (id) => `manager-slot-edit-${id}`,
	rowDelete: (id) => `manager-slot-delete-${id}`,
};

export const MANAGER_SLOT_EDITOR = {
	dialog: 'manager-slot-dialog',
	date: 'manager-slot-date',
	startTime: 'manager-slot-start-time',
	endTime: 'manager-slot-end-time',
	capacity: 'manager-slot-capacity',
	capacityMinus: 'manager-slot-capacity-minus',
	capacityPlus: 'manager-slot-capacity-plus',
	error: 'manager-slot-error',
	submit: 'manager-slot-submit',
	cancel: 'manager-slot-cancel',
};

export const MANAGER_DAY_OF = {
	section: 'manager-day-of-section',
	skeleton: 'manager-day-of-skeleton',
	empty: 'manager-day-of-empty',
	progress: 'manager-day-of-progress',
	others: 'manager-day-of-others',
	showCode: 'manager-day-of-show-code',
	codeFor: (id) => `manager-day-of-code-for-${id}`,
	codeSheet: 'manager-day-of-code-sheet',
	row: (id) => `manager-day-of-row-${id}`,
	more: (id) => `manager-day-of-more-${id}`,
	checkIn: (id) => `manager-day-of-check-in-${id}`,
	noShow: (id) => `manager-day-of-no-show-${id}`,
	reschedule: (id) => `manager-day-of-reschedule-${id}`,
	call: (id) => `manager-day-of-call-${id}`,
	done: (id) => `manager-day-of-done-${id}`,
	// A check-in that is on the queue rather than on the server.
	queued: (id) => `manager-day-of-queued-${id}`,
};

export const MANAGER_NO_SHOW = {
	sheet: 'manager-no-show-sheet',
	note: 'manager-no-show-note',
	error: 'manager-no-show-error',
	submit: 'manager-no-show-submit',
	cancel: 'manager-no-show-cancel',
};

export const MANAGER_RESCHEDULE = {
	sheet: 'manager-reschedule-sheet',
	empty: 'manager-reschedule-empty',
	option: (id) => `manager-reschedule-option-${id}`,
	reason: 'manager-reschedule-reason',
	error: 'manager-reschedule-error',
	submit: 'manager-reschedule-submit',
	cancel: 'manager-reschedule-cancel',
};

export const MANAGER_BROADCAST = {
	sheet: 'manager-broadcast-sheet',
	message: 'manager-broadcast-message',
	count: 'manager-broadcast-count',
	review: 'manager-broadcast-review',
	confirm: 'manager-broadcast-confirm',
	back: 'manager-broadcast-back',
	cancel: 'manager-broadcast-cancel',
	error: 'manager-broadcast-error',
	report: 'manager-broadcast-report',
	reportRow: (id) => `manager-broadcast-report-${id}`,
	done: 'manager-broadcast-done',
};

export const MANAGER_VENUE = {
	section: 'manager-venue-section',
	address: 'manager-venue-address',
	map: 'manager-venue-map',
	instructions: 'manager-venue-instructions',
	contact: 'manager-venue-contact',
	contactCall: 'manager-venue-contact-call',
	empty: 'manager-venue-empty',
};
