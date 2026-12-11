/** Background colours used for avatars in Figma. */
const palette = [
  'bg-primary-tint',
  'bg-pending-bg',
  'bg-waiting-bg',
  'bg-avatar-rose',
  'bg-avatar-indigo',
] as const;

export type AvatarColour = (typeof palette)[number];

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  const last = words[words.length - 1];
  if (!first || !last) return '?';
  if (words.length === 1) return first.slice(0, 2).toUpperCase();
  return (first.charAt(0) + last.charAt(0)).toUpperCase();
}

/** Stable colour for the same person on every screen. */
export function avatarColour(seed: string): AvatarColour {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return palette[hash % palette.length] ?? 'bg-primary-tint';
}
