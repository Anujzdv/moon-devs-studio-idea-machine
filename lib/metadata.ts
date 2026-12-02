/** Browser-safe contracts and validation. No environment variables or provider code. */
export type BriefInput = {
  brief: string;
  type: "music" | "film";
  language: "English" | "Hindi" | "Hinglish";
  workTitle: string;
  genre: string;
  mood: string;
  audience: string;
  voice: string;
  credits: string;
  links: string;
};

export type TitleSuggestion = {
  angle: "Direct" | "Emotional" | "Story";
  text: string;
};

export type ReleaseDraft = {
  titles: TitleSuggestion[];
  description: string;
  hashtags: string[];
  warnings: string[];
};

export type GeneratedFields = {
  titles: TitleSuggestion[];
  introduction: string;
  hashtags: string[];
};

export const INPUT_LIMITS = {
  brief: 4_000,
  workTitle: 70,
  genre: 100,
  mood: 100,
  audience: 160,
  voice: 300,
  credits: 1_500,
  links: 1_500,
} as const;

export const TITLE_LIMIT = 100;
export const DESCRIPTION_BYTE_LIMIT = 5_000;
export const FACTUAL_BYTE_LIMIT = 3_000;
export const INTRODUCTION_BYTE_LIMIT = 1_200;
export const TITLE_ANGLES = ["Direct", "Emotional", "Story"] as const;
export const BRIEF_GUIDANCE = "Describe what the song or film is about in a clear sentence of at least five words. A title or random text alone is not enough.";

// Unicode code points, not UTF-16 code units or visible grapheme clusters.
export function countCharacters(text: string): number {
  return Array.from(text).length;
}

export function countBytes(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

const unsafeCharacters = /[<>\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
const unpairedSurrogate = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u;
const hashtagPattern = /^#[\p{L}\p{N}][\p{L}\p{M}\p{N}_]*$/u;
const urlPattern = /\b[a-z][a-z\d+.-]*:\/\/|\bwww\.|(?:[\p{L}\p{N}][\p{L}\p{N}-]*\.)+[\p{L}]{2,}(?:\b|\/)/iu;

export class MetadataValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MetadataValidationError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));
}

function containsUnsafeCharacters(text: string): boolean {
  return unsafeCharacters.test(text) || unpairedSurrogate.test(text);
}

function canonical(text: string): string {
  return text.normalize("NFKC").toLocaleLowerCase("en").replace(/[^\p{L}\p{M}\p{N}]+/gu, "");
}

/** A conservative local sufficiency check, not a claim to understand the brief. */
export function briefIssue(brief: string): string | null {
  if (!brief.trim()) return "Add a song or film idea to get started.";
  const words = brief.normalize("NFKC").match(/[\p{L}\p{M}]+/gu) ?? [];
  const distinct = new Set(words.map((word) => word.toLocaleLowerCase("en")));
  const letters = words.join("");
  if (words.length < 5 || distinct.size < 4 || countCharacters(letters) < 16) return BRIEF_GUIDANCE;
  return null;
}

export function parseBriefInput(value: unknown): BriefInput {
  if (!isRecord(value)) throw new MetadataValidationError("Send a creative brief as a JSON object.");
  const allowed = ["type", "language", ...Object.keys(INPUT_LIMITS)];
  if (Object.keys(value).some((key) => !allowed.includes(key))) {
    throw new MetadataValidationError("The request contains an unsupported field.");
  }
  if (value.type !== "music" && value.type !== "film") {
    throw new MetadataValidationError("Choose music or film.");
  }
  if (!["English", "Hindi", "Hinglish"].includes(value.language as string)) {
    throw new MetadataValidationError("Choose English, Hindi, or Hinglish.");
  }
  const fields: Record<string, string> = {};
  for (const [field, maximum] of Object.entries(INPUT_LIMITS)) {
    const raw = value[field];
    if ((raw === undefined && field !== "brief") || (typeof raw === "string" && !raw.trim() && field !== "brief")) {
      fields[field] = "";
      continue;
    }
    if (typeof raw !== "string") throw new MetadataValidationError(`${field} must be text.`);
    if (countCharacters(raw) > maximum) {
      throw new MetadataValidationError(`${field} must be ${maximum.toLocaleString("en")} characters or fewer.`);
    }
    if (containsUnsafeCharacters(raw)) {
      throw new MetadataValidationError(`${field} contains unsupported characters. Remove angle brackets or control characters.`);
    }
    if (!["brief", "credits", "links"].includes(field) && /[\r\n]/u.test(raw)) {
      throw new MetadataValidationError(`${field} must be a single line.`);
    }
    // Preserve supplied factual blocks byte-for-byte; trim ordinary context only.
    fields[field] = field === "credits" || field === "links" ? raw : raw.trim();
  }
  const issue = briefIssue(fields.brief);
  if (issue) throw new MetadataValidationError(issue);
  if (countBytes(fields.credits) + countBytes(fields.links) > FACTUAL_BYTE_LIMIT) {
    throw new MetadataValidationError("Credits and links together must be 3,000 UTF-8 bytes or fewer.");
  }
  if (fields.links) {
    const links = fields.links.split(/\r?\n/u).filter((line) => line.trim());
    if (links.length > 5) throw new MetadataValidationError("Use up to five approved links, one HTTPS URL per line.");
    for (const line of links) {
      let url: URL;
      try { url = new URL(line.trim()); } catch {
        throw new MetadataValidationError("Enter one complete HTTPS URL per line in approved links.");
      }
      if (url.protocol !== "https:" || url.username || url.password || /\s/u.test(line.trim())) {
        throw new MetadataValidationError("Approved links must be HTTPS URLs without embedded credentials.");
      }
    }
  }
  return { ...fields, type: value.type, language: value.language } as BriefInput;
}

export function descriptionWithHashtags(draft: Pick<ReleaseDraft, "description" | "hashtags">): string {
  return [draft.description, draft.hashtags.join(" ")].filter(Boolean).join("\n\n");
}

/** Re-run after edits. These are format checks, never a factual or quality score. */
export function validateDraft(draft: ReleaseDraft): string[] {
  const errors: string[] = [];
  if (draft.titles.length !== 3) errors.push("Keep three title alternatives.");
  for (const [index, title] of draft.titles.entries()) {
    if (!title.text.trim()) errors.push(`Title ${index + 1} is empty.`);
    if (countCharacters(title.text) > TITLE_LIMIT) errors.push(`Title ${index + 1} exceeds 100 characters.`);
    if (containsUnsafeCharacters(title.text) || /[\r\n]/u.test(title.text)) errors.push(`Title ${index + 1} contains unsupported characters.`);
  }
  if (new Set(draft.titles.map((title) => canonical(title.text))).size !== draft.titles.length) {
    errors.push("Give each title a different wording.");
  }
  if (!draft.description.trim()) errors.push("Add a description.");
  if (containsUnsafeCharacters(draft.description)) errors.push("The description contains unsupported characters.");
  if (countBytes(descriptionWithHashtags(draft)) > DESCRIPTION_BYTE_LIMIT) {
    errors.push("The description and hashtags together exceed 5,000 UTF-8 bytes.");
  }
  if (draft.hashtags.length < 3 || draft.hashtags.length > 5) errors.push("Use three to five relevant hashtags.");
  if (draft.hashtags.some((tag) => !hashtagPattern.test(tag) || countCharacters(tag) > 40)) {
    errors.push("Hashtags must start with #, contain only letters, marks, numbers or underscores, and stay within 40 characters.");
  }
  if (new Set(draft.hashtags.map((tag) => tag.normalize("NFKC").toLocaleLowerCase("en"))).size !== draft.hashtags.length) {
    errors.push("Remove duplicate hashtags.");
  }
  return errors;
}

export function composeExport(draft: ReleaseDraft, selectedTitle: number): string {
  const title = draft.titles[selectedTitle]?.text ?? draft.titles[0]?.text ?? "";
  return `${title}\n\n${descriptionWithHashtags(draft)}`;
}

export function parseGeneratedFields(value: unknown, input: BriefInput): GeneratedFields {
  const invalid = () => new MetadataValidationError("The AI returned a draft that did not pass our checks. Try generating again.");
  if (!isRecord(value) || !hasExactKeys(value, ["titles", "introduction", "hashtags"])) throw invalid();
  if (typeof value.introduction !== "string" || !Array.isArray(value.titles) || !Array.isArray(value.hashtags)) throw invalid();
  if (value.titles.length !== 3 || value.hashtags.some((tag) => typeof tag !== "string")) throw invalid();
  for (const [index, title] of value.titles.entries()) {
    if (!isRecord(title) || !hasExactKeys(title, ["angle", "text"]) || title.angle !== TITLE_ANGLES[index] || typeof title.text !== "string") throw invalid();
    if (input.workTitle && !title.text.includes(input.workTitle)) throw invalid();
  }
  const fields = value as GeneratedFields;
  if (countBytes(fields.introduction) > INTRODUCTION_BYTE_LIMIT || countBytes(fields.hashtags.join(" ")) > 400) throw invalid();
  if (validateDraft({ titles: fields.titles, description: fields.introduction, hashtags: fields.hashtags, warnings: [] }).length) throw invalid();
  const generatedText = [...fields.titles.map((title) => title.text), fields.introduction, ...fields.hashtags].join("\n");
  if (urlPattern.test(generatedText)) throw invalid();
  // Dates and promotional assertions are conservatively rejected unless their
  // exact text was supplied. This is a limited check, not fact verification.
  const supplied = Object.values(input).join("\n").normalize("NFKC").toLocaleLowerCase("en");
  const explicitClaims = generatedText.match(/\b(?:19|20)\d{2}\b|\b\d{1,2}[/-]\d{1,2}(?:[/-]\d{2,4})?\b|\b(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}\b|\b(?:award[- ]winning|best[- ]selling|number one|viral hit|guaranteed|all rights reserved|copyright)\b|पुरस्कार विजेता/giu) ?? [];
  if (explicitClaims.some((claim) => !supplied.includes(claim.normalize("NFKC").toLocaleLowerCase("en")))) throw invalid();
  return fields;
}

export function assembleDraft(fields: GeneratedFields, input: BriefInput): ReleaseDraft {
  const sections = [fields.introduction];
  if (input.credits) sections.push(`${input.language === "Hindi" ? "श्रेय" : "Credits"}\n${input.credits}`);
  if (input.links) sections.push(`${input.language === "Hindi" ? "लिंक" : "Links"}\n${input.links}`);
  const draft: ReleaseDraft = {
    titles: fields.titles,
    description: sections.join("\n\n"),
    hashtags: fields.hashtags,
    warnings: ["AI-generated draft. Review facts, language, credits and rights before publishing."],
  };
  const errors = validateDraft(draft);
  if (errors.length) throw new MetadataValidationError(errors[0]);
  return draft;
}
