// Test IDs for the two audience pages, /for-brands and /for-creators. Naming
// follows the directive in ./auth.js.

export const BRANDS_PAGE = {
	page: 'brands-page',
	hero: 'brands-hero',
	ctaTop: 'brands-cta-top',
	ctaBottom: 'brands-cta-bottom',
	shortlist: 'brands-shortlist',
	shortlistRow: (i) => `brands-shortlist-row-${i}`,
	pricing: 'brands-pricing',
	promises: 'brands-promises',
	promise: (key) => `brands-promise-${key}`,
	report: 'brands-report',
};

export const CREATORS_PAGE = {
	page: 'creators-page',
	hero: 'creators-hero',
	ctaTop: 'creators-cta-top',
	ctaBottom: 'creators-cta-bottom',
	money: 'creators-money',
	moneyAmount: 'creators-money-amount',
	protections: 'creators-protections',
	protection: (key) => `creators-protection-${key}`,
	record: 'creators-record',
};
