// The public site: /about, the 404, the menu and the counted sections. Home and
// the audience pages have their own ids in their own files.

export const MARKETING = {
	// Page shells, one id each, so a test can assert it landed on the page it
	// asked for rather than on the SPA's catch-all.
	about: 'about-page',
	aboutHero: 'about-hero',
	aboutStudio: 'about-studio',
	aboutStudioLink: 'about-studio-link',
	aboutAsk: 'about-ask',
	notFound: 'not-found-page',

	// The marketing-only navbar. A variant of the shared one, so its ids are
	// its own — a test that asserts on `site-navbar` is asking about the
	// authenticated bar and must keep finding it.
	navbar: 'marketing-navbar',
	navLogo: 'marketing-nav-logo',
	navSignIn: 'marketing-nav-signin',
	navJoin: 'marketing-nav-join',
	navMenuButton: 'marketing-nav-menu-btn',
	navMenu: 'marketing-nav-menu',

	// The creators featured on the homepage. `section` is absent entirely
	// below the floor — a test asserting it is *not* there is asserting the
	// honesty rule, so it needs an id that can be looked for and missed.
	leaderboard: 'marketing-leaderboard',
	// The shape held open while the request is in flight. **A different id
	// from the real section on purpose**: a test asserting the section is
	// absent below the floor must not be satisfied by the skeleton that
	// stands in for it before anybody knows.
	leaderboardSkeleton: 'marketing-leaderboard-skeleton',
	leaderboardCard: (id) => `marketing-leaderboard-card-${id}`,
	// The case-study strip on home and /for-brands. Keyed on the slug
	// rather than a position: a slug is what a failing check can name.
	caseStudyStrip: 'marketing-case-studies',
	caseStudyCard: (slug) => `marketing-case-study-${slug}`,
	caseStudyResult: (slug) => `marketing-case-study-result-${slug}`,
	caseStudyAll: 'marketing-case-studies-all',
	leaderboardName: (id) => `marketing-leaderboard-name-${id}`,
	leaderboardSignal: (id) => `marketing-leaderboard-signal-${id}`,
	leaderboardMonogram: (id) => `marketing-leaderboard-monogram-${id}`,

	// The brand wall — logos of businesses that have actually finished a
	// campaign here. Same two-id arrangement as the leaderboard, and for the
	// same reason: the section is absent entirely below the floor, so a test
	// asserting it is missing must not be satisfied by the skeleton standing
	// in for it before anybody knows.
	brandWall: 'marketing-brand-wall',
	brandWallSkeleton: 'marketing-brand-wall-skeleton',
	brandWallCard: (id) => `marketing-brand-wall-card-${id}`,
	brandWallLogo: (id) => `marketing-brand-wall-logo-${id}`,

	// Shared furniture.
	proof: 'marketing-proof',
	proofFigure: (key) => `marketing-proof-${key}`,
	proofReserve: 'marketing-proof-reserve',

};
