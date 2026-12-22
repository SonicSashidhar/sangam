// Languages a person can prefer. Hinglish is Hindi written in Roman script.
export const languages = {
  en: "English",
  hinglish: "Hinglish (Hindi in English letters)",
  hi: "हिन्दी (Hindi)",
} as const;
export type Language = keyof typeof languages;

export const isLanguage = (value: unknown): value is Language =>
  typeof value === "string" && Object.hasOwn(languages, value);

// Common Roman-script Hindi words that are not English words.
const hinglish =
  /\b(?:hai|hain|kya|kyu|kyun|kab|kaise|kaisa|kahan|kaun|kaunsa|kaunsi|konsa|konsi|nahi|nahin|mujhe|mera|meri|mere|mai|maine|aap|aapka|aapki|aapke|aapko|hum|humein|karna|karo|karni|karke|kar|karta|karte|chahiye|sakta|sakte|sakti|raha|rahi|rahe|gaya|gayi|hoga|hogi|liye|batao|bataiye|aur|kitna|kitne|kitni|khulta|khulti|khulega|subah|shaam|raat|namaste|dhanyavaad|shukriya|dawai|ka|ki|ke|ko|mein|tha|thi|baje|dijiye|kal|aaj)\b/gi;
const english =
  /\b(?:the|is|are|was|what|when|where|which|who|how|can|could|do|does|did|i|my|you|your|please|for|of|and|there|have|will|thanks|hello|hi)\b/i;

// Pick a language for server-written text. Short or unclear messages use the person's preference.
export function detect(text: string, preferred: Language = "en"): Language {
  if (/[\u0900-\u097f]/.test(text)) return "hi";
  const hits = text.match(hinglish)?.length ?? 0;
  if (hits > 1 || (hits && !english.test(text))) return "hinglish";
  return english.test(text) ? "en" : preferred;
}

// Text the server writes itself when a model reply is missing or invalid.
export const phrases = {
  en: {
    unavailable: "I’m unavailable. Please try again later.",
    busy: "I’m still handling another request. Please ask again shortly.",
    changed: "Agent information changed. Please ask again.",
    holding: "I’ll check with the owner and get back to you.",
    overdue: (owner: string) =>
      `${owner} hasn’t replied yet. Your request is still open and the answer will come here.`,
    empty: (name: string) => `What would you like to ask ${name}?`,
  },
  hinglish: {
    unavailable: "Main abhi available nahi hoon. Thodi der baad try kijiye.",
    busy: "Main abhi ek aur request dekh raha hoon. Thodi der mein phir poochhiye.",
    changed: "Jaankari abhi update hui hai. Kripya phir se poochhiye.",
    holding: "Main owner se poochh kar aapko batata hoon.",
    overdue: (owner: string) =>
      `${owner} ka jawab abhi nahi aaya hai. Aapki request open hai, jawab yahin milega.`,
    empty: (name: string) => `Aap ${name} se kya poochhna chahte hain?`,
  },
  hi: {
    unavailable: "मैं अभी उपलब्ध नहीं हूँ। कृपया थोड़ी देर बाद कोशिश करें।",
    busy: "मैं अभी एक और अनुरोध देख रहा हूँ। कृपया थोड़ी देर में फिर पूछें।",
    changed: "जानकारी अभी बदली है। कृपया फिर से पूछें।",
    holding: "मैं ओनर से पूछकर आपको बताता हूँ।",
    overdue: (owner: string) =>
      `${owner} का जवाब अभी नहीं आया है। आपका अनुरोध खुला है, जवाब यहीं मिलेगा।`,
    empty: (name: string) => `आप ${name} से क्या पूछना चाहते हैं?`,
  },
} satisfies Record<Language, unknown>;
