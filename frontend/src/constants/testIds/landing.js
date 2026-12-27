// Test IDs for the public home page. Naming follows the directive in ./auth.js
// (keys camelCase, values kebab-case `<feature>-<element>[-<qualifier>]`).
//
// Ids that shipped before keep their exact values — `landing-page`,
// `hero-heading`, `hero-cta-brand` and the rest — so anything already written
// against them keeps finding the same control, even where the element around
// it has changed.

export const LANDING = {
	page: 'landing-page',
};

export const LANDING_PAGE = {
	page: 'landing-page',
	hero: 'hero-section',
	// One example campaign at each stage.
	board: 'landing-board',
	stage: (n) => `landing-stage-${n}`,
	creators: 'landing-for-creators',
	ctaBrand: 'hero-cta-brand',
	ctaCreator: 'hero-cta-creator',
	steps: 'landing-steps',
	step: (n) => `landing-step-${n}`,
	promises: 'landing-promises',
	promise: (key) => `landing-promise-${key}`,
};
