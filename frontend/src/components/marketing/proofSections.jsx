// The four counted sections on home, and the counted city, in one chunk.
//
// **One module so there is one chunk.** They sit below the fold on every
// width, they all read a public endpoint, and between them they import
// framer-motion — 36KB gzip in front of a page whose LCP is its h1, which is
// the one regression the homepage is measured against. Lazily, and requested
// at idle, they cost the first paint nothing: `Home.jsx` asks for them from
// `requestIdleCallback`, the same arrangement the hero slider uses for slides
// B–D.
//
// **A barrel rather than four chunk-named imports.** webpack groups imports
// by chunk name, so four would also be one file — but then the name is
// repeated four times and the fifth copy is the one somebody spells
// differently. One specifier, one name, one place to read what is in it.
//
// Nothing here is a re-export of convenience: each of these is a section of
// the home page, and a module that gained an unrelated component would be a
// chunk the homepage downloads for no reason.
export { default as ProofStrip } from "@/components/marketing/ProofStrip";
export { default as CountedGeography } from "@/components/marketing/CountedGeography";
export { default as BrandWall } from "@/components/marketing/BrandWall";
export { default as CaseStudyStrip } from "@/components/marketing/CaseStudyStrip";
export { default as CreatorLeaderboard } from "@/components/marketing/CreatorLeaderboard";
