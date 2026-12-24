import { inAppBrowser } from "@/lib/inAppBrowser";

const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)";

test.each([
    [ANDROID, false],
    [`${IPHONE} Version/18.1 Mobile/15E148 Safari/604.1`, false],
    [`${IPHONE} Mobile/22B83 Instagram 350.0.0.0 (iPhone16,1)`, true],
    [`${IPHONE} Mobile/22B83 [FBAN/FBIOS;FBAV/480.0]`, true],
    [ANDROID.replace("Pixel 8)", "Pixel 8; wv)"), true],
])("%s", (agent, inside) => {
    expect(inAppBrowser(agent)).toBe(inside);
});
