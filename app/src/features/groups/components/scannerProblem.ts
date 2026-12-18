import { isStaleVersionError } from '@/lib/staleVersion';

export type ScannerState =
  | 'idle'
  | 'starting'
  | 'scanning'
  | 'denied'
  | 'no-camera'
  | 'busy'
  | 'insecure'
  | 'updating'
  | 'failed';

/** Turns a camera or loading error into what to tell the person. */
export function scannerProblem(e: unknown): ScannerState {
  const text = e instanceof Error ? `${e.name} ${e.message}` : String(e);
  if (isStaleVersionError(e)) return 'updating';
  if (/NotAllowed|denied|permission/i.test(text)) return 'denied';
  if (/NotFound|DevicesNotFound|no camera/i.test(text)) return 'no-camera';
  if (/NotReadable|TrackStart|Could not start video source/i.test(text)) return 'busy';
  if (/secure context|https|not supported|undefined is not an object|getUserMedia/i.test(text))
    return 'insecure';
  return 'failed';
}
