const terms = new Set([
  "arse", "bastard", "bitch", "bollocks", "crap", "cunt", "damn", "dick",
  "fuck", "fucking", "motherfucker", "piss", "shit", "slut", "twat", "whore"
]);

function normalize(value: string): string {
  return value
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[0]/g, "o")
    .replace(/[1!]/g, "i")
    .replace(/[3]/g, "e")
    .replace(/[4@]/g, "a")
    .replace(/[5$]/g, "s")
    .replace(/[7]/g, "t")
    .replace(/[^a-z]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function containsProfanity(value: string): boolean {
  return normalize(value).split(" ").some((word) => terms.has(word));
}

export function confirmPoliteLanguage(value: string): boolean {
  return !containsProfanity(value) || window.confirm(
    "This message may contain profanity. Do you want to send it anyway?"
  );
}
