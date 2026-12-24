/**
 * The photographs on the public pages, by name.
 *
 * A page names a photo and never a path, so replacing one is one entry here.
 * `scripts/prepare-photos.mjs` makes the two widths of each and prints the
 * lines to paste in. The `alt` is one plain sentence and names nobody.
 *
 * `focal` is where the subject is, as a CSS object-position: the same picture
 * is a wide card on a laptop and a tall one on a phone.
 */
const photo = (name, small, large, alt, focal) => ({
    src: `/img/photos/${name}-${large}.webp`,
    srcSet: `/img/photos/${name}-${small}.webp ${small}w, /img/photos/${name}-${large}.webp ${large}w`,
    alt,
    focal,
});

export const PHOTOS = {
    "brands-full-room": photo(
        "brands-full-room", 1200, 2400,
        "A packed restaurant at dinner, long tables of people eating, two of them photographing their food.",
        "70% 50%",
    ),
    "creators-on-shoot": photo(
        "creators-on-shoot", 1200, 2400,
        "A man photographing a dessert on a café table with his phone, beside a window.",
        "85% 50%",
    ),
    "auth-login": photo(
        "auth-login", 900, 1800,
        "Two people at a café table looking at a phone together, coffee cups and an open notebook between them.",
        "50% 60%",
    ),
    "auth-signup": photo(
        "auth-signup", 900, 1800,
        "A woman adjusting a ring light on a small camera rig set up on a bar counter.",
        "50% 72%",
    ),
    "not-found": photo(
        "not-found", 1200, 2400,
        "An empty café in the afternoon, chairs stacked on the tables and sunlight across the wooden floor.",
        "50% 50%",
    ),
};

/** The photo, or a thrown error: a misspelt name must fail loudly rather than
 * draw an empty box nobody notices. */
export function photoSlot(name) {
    const found = PHOTOS[name];
    if (!found) throw new Error(`Unknown photo "${name}": add it to content/photoSlots.js`);
    return found;
}
