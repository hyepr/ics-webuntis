import i18next from "i18next";
import Backend from "i18next-fs-backend";
import path from "path";

/*
 * No longer wired up as Express middleware (there's no end-user request to
 * detect a language from anymore - the sync loop runs in the background).
 * Use i18next.getFixedT(user.language || "de") to get a translator for a
 * given configured user instead.
 */
i18next.use(Backend).init({
  showSupportNotice: false,
  fallbackLng: "de",
  supportedLngs: ["en", "de"], // Add more languages as needed
  preload: ["en", "de"],
  // Loads translation files synchronously so getFixedT() works right after
  // this module loads, with no request/response cycle to defer init onto.
  initImmediate: false,
  backend: {
    loadPath: path.join(__dirname, "../locales/{{lng}}/{{ns}}.json"),
  },
});

export default i18next;
