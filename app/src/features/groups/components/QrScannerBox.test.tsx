import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { QrScannerBox } from './QrScannerBox';

describe('QR scanner box', () => {
  it('never hides the video with display:none (qr-scanner would shrink it to 0x0 for good)', () => {
    const { container } = render(<QrScannerBox onResult={() => undefined} />);
    const video = container.querySelector('video');
    expect(video).not.toBeNull();
    expect(video?.className).not.toMatch(/\b(hidden|invisible)\b/);
    expect(video?.className).toContain('opacity-0');
  });
});
