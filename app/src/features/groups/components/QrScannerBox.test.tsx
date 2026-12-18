import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QrScannerBox } from './QrScannerBox';
import { scannerProblem } from './scannerProblem';

describe('QR scanner box', () => {
  it('never hides the video with display:none (qr-scanner would shrink it to 0x0 for good)', () => {
    const { container } = render(<QrScannerBox onResult={() => undefined} />);
    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    expect(video?.className).not.toMatch(/\b(hidden|invisible)\b/);
    expect(video?.className).toContain('opacity-0');
  });

  it('says what went wrong with the camera', () => {
    const named = (name: string, message = '') => Object.assign(new Error(message), { name });
    expect(scannerProblem(named('NotAllowedError'))).toBe('denied');
    expect(scannerProblem(named('NotReadableError', 'Could not start video source'))).toBe('busy');
    expect(scannerProblem(named('NotFoundError'))).toBe('no-camera');
    expect(
      scannerProblem(new TypeError('Failed to fetch dynamically imported module: /assets/qr.js')),
    ).toBe('updating');
    expect(scannerProblem(named('AbortError'))).toBe('failed');
  });
});
