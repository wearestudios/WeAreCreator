/**
 * Whether this page is open inside another app's own browser.
 *
 * Google answers a sign-in from one with an error page
 * (`disallowed_useragent`), and a campaign link in a direct message opens in
 * exactly that. `; wv)` is Android's mark for an embedded page.
 */
export const inAppBrowser = (agent = navigator.userAgent) =>
    /\bInstagram\b|\bFBA[NV]\b|\bFB_IAB\b|; wv\)/.test(agent || "");
