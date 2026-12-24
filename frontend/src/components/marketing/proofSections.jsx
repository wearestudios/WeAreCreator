// The counted sections on home, and the counted city, in one chunk.
//
// None of them is on the first screen and each reads a public endpoint, so
// `Home.jsx` asks for this from `requestIdleCallback` and the first paint does
// not wait for it.
//
// **A barrel rather than five chunk-named imports.** webpack groups imports by
// chunk name, so five would also be one file, but the name would be repeated
// five times and one copy would end up spelled differently. A component
// re-exported here is one the home page downloads, so nothing else belongs.
export { default as ProofStrip } from "@/components/marketing/ProofStrip";
export { default as CountedGeography } from "@/components/marketing/CountedGeography";
export { default as BrandWall } from "@/components/marketing/BrandWall";
export { default as CaseStudyStrip } from "@/components/marketing/CaseStudyStrip";
export { default as CreatorLeaderboard } from "@/components/marketing/CreatorLeaderboard";
