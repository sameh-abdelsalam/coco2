/** Prefixes that form one name with the word after them ("عبد الرحمن", "أبو بكر"). */
const COMPOUND_PREFIXES = new Set(['عبد', 'أبو', 'ابو', 'أم', 'ام', 'آل', 'بن', 'ابن']);

/** Splits a name into its parts, keeping compound names such as "عبد الرحمن" as one part. */
const nameParts = (name: string): string[] => {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const parts: string[] = [];
  for (let i = 0; i < words.length; i++) {
    if (COMPOUND_PREFIXES.has(words[i]) && i + 1 < words.length) {
      parts.push(`${words[i]} ${words[i + 1]}`);
      i++;
    } else {
      parts.push(words[i]);
    }
  }
  return parts;
};

/**
 * Shortens a full name to two parts (first and last) for tight spaces.
 * Compound names ("عبد الرحمن") count as one part, since "عبد" alone is not a name.
 */
export const formatTwoPartName = (name: string): string => {
  if (!name) return '';
  const parts = nameParts(name);
  if (parts.length <= 2) return parts.join(' ');
  return `${parts[0]} ${parts[parts.length - 1]}`;
};
