// The languages a guest can be helped in. A renter can come from anywhere: the reply, the spoken guide and the
// speech recognition follow the language the guest writes or speaks, not a short fixed list.
// Codes are ISO 639-1; LOCALE is what the browser's speech synthesis and recognition take.
export const LANGUAGES = {
  en: "English", de: "German", it: "Italian", fr: "French", es: "Spanish", pl: "Polish", pt: "Portuguese", nl: "Dutch",
  sv: "Swedish", da: "Danish", no: "Norwegian", fi: "Finnish", cs: "Czech", sk: "Slovak", hu: "Hungarian", ro: "Romanian",
  bg: "Bulgarian", el: "Greek", hr: "Croatian", sr: "Serbian", sl: "Slovenian", uk: "Ukrainian", ru: "Russian", tr: "Turkish",
  ar: "Arabic", he: "Hebrew", fa: "Persian", hi: "Hindi", bn: "Bengali", ur: "Urdu", zh: "Chinese", ja: "Japanese",
  ko: "Korean", vi: "Vietnamese", th: "Thai", id: "Indonesian", ms: "Malay", tl: "Filipino", sw: "Swahili", lt: "Lithuanian", lv: "Latvian", et: "Estonian",
};
export const LOCALE = {
  en: "en-GB", de: "de-DE", it: "it-IT", fr: "fr-FR", es: "es-ES", pl: "pl-PL", pt: "pt-PT", nl: "nl-NL", sv: "sv-SE", da: "da-DK",
  no: "nb-NO", fi: "fi-FI", cs: "cs-CZ", sk: "sk-SK", hu: "hu-HU", ro: "ro-RO", bg: "bg-BG", el: "el-GR", hr: "hr-HR", sr: "sr-RS",
  sl: "sl-SI", uk: "uk-UA", ru: "ru-RU", tr: "tr-TR", ar: "ar-SA", he: "he-IL", fa: "fa-IR", hi: "hi-IN", bn: "bn-IN", ur: "ur-PK",
  zh: "zh-CN", ja: "ja-JP", ko: "ko-KR", vi: "vi-VN", th: "th-TH", id: "id-ID", ms: "ms-MY", tl: "fil-PH", sw: "sw-KE", lt: "lt-LT", lv: "lv-LV", et: "et-EE",
};
export const isLanguage = (code) => Object.hasOwn(LANGUAGES, String(code || ""));
export const nameOf = (code) => LANGUAGES[code] || null;

// Scripts that name their language almost by themselves. Checked on letters only, so numbers and emoji do not count.
const SCRIPTS = [
  ["ko", /[가-힯ᄀ-ᇿ]/g], ["zh", /[一-鿿]/g], ["th", /[฀-๿]/g], ["he", /[֐-׿]/g],
  ["el", /[Ͱ-Ͽ]/g], ["hi", /[ऀ-ॿ]/g], ["bn", /[ঀ-৿]/g], ["ar", /[؀-ۿ]/g], ["cyrl", /[Ѐ-ӿ]/g],
];
const KANA = /[぀-ヿ]/g, HAN = /[一-鿿]/g;
const count = (s, re) => (String(s).match(re) || []).length;

/**
 * The language a text is written in, when its script says so: Japanese kana, Korean, Chinese, Thai, Hebrew,
 * Greek, Devanagari, Bengali, Arabic script (Persian and Urdu by their own letters), Cyrillic (Ukrainian,
 * Bulgarian, Serbian by theirs, else Russian). Latin script returns null: that needs the model.
 */
export function scriptLanguage(text) {
  const s = String(text || ""), letters = count(s, /\p{L}/gu);
  if (!letters) return null;
  const kana = count(s, KANA);
  if (kana && (kana + count(s, HAN)) / letters >= 0.4) return "ja";   // Japanese mixes kana with Chinese characters
  for (const [code, re] of SCRIPTS) {
    if (count(s, re) / letters < 0.4) continue;
    if (code === "ar") return /[پچژگ]/.test(s) ? (/[ٹڈڑںے]/.test(s) ? "ur" : "fa") : /[ٹڈڑںے]/.test(s) ? "ur" : "ar";
    if (code === "cyrl") return /[їєґі]/i.test(s) ? "uk" : /[ђћџљњ]/i.test(s) ? "sr" : /(^|[\s,.!?])(съм|няма|има|не е)(?=$|[\s,.!?])/i.test(s) || /ъ[а-я]/i.test(s) && !/ы/i.test(s) ? "bg" : "ru";
    return code;
  }
  return null;
}

/** One choice question for the language of a guest's text, over every language above. */
export const languageQuestion = () => ({ type: "choice", instructions: "In which language is the guest's text written?", criteria: { ...LANGUAGES } });

/**
 * The language of `text`: from its script when that is clear, else asked from the decision model with the
 * full list. Returns a code from LANGUAGES, or null when it cannot tell.
 */
export async function detectLanguage(text, decide) {
  const t = String(text || "").trim();
  if (!t) return null;
  const s = scriptLanguage(t);
  if (s) return s;
  if (!decide) return null;
  try {
    const a = await decide(t, { language: languageQuestion() }, { pass: "language" });
    const [code, p] = Object.entries(a?.language?.probabilities || {}).sort((x, y) => y[1] - x[1])[0] || [];
    return isLanguage(code) && p >= 0.4 ? code : null;
  } catch { return null; }
}

/** Gradium's speech to text and text to speech know these; for any other language it is asked to find the language itself. */
export const HEARD = new Set(["en", "fr", "de", "es", "pt"]);
export const hearingLanguage = (code) => (HEARD.has(code) ? code : "any");
