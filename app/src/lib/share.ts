/** Copies text. Returns false when the browser refuses (e.g. not https, permission denied). */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'failed';

/**
 * Opens the phone's share sheet (WhatsApp etc.) when available; otherwise copies the text and
 * link so the user can paste them. Works the same on localhost, Vercel and later in Capacitor.
 */
export async function shareOrCopy(data: {
  title: string;
  text: string;
  url: string;
}): Promise<ShareResult> {
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share(data);
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      // fall through to copying
    }
  }
  return (await copyText(`${data.text} ${data.url}`)) ? 'copied' : 'failed';
}
