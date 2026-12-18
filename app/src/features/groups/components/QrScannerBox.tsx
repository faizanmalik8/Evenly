import { useEffect, useRef, useState } from 'react';
import { Icon } from '@/components/ui';
import { cn } from '@/lib/cn';
import { isStaleVersionError, reloadForNewVersion } from '@/lib/staleVersion';
import { scannerProblem, type ScannerState } from './scannerProblem';

type Scanner = { stop: () => void; destroy: () => void };

/**
 * Figma "Join group" scanner: dark box with teal corners. The camera starts only when the user
 * taps (no surprise permission prompt). Needs https or localhost, which Vercel provides.
 * The library is loaded on demand so it doesn't slow down the first screen.
 */
export function QrScannerBox({ onResult }: { onResult: (text: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const scannerRef = useRef<Scanner | null>(null);
  const onResultRef = useRef(onResult);
  const [state, setState] = useState<ScannerState>('idle');
  /** The browser's own error name, shown small so a bug report can say exactly what failed. */
  const [detail, setDetail] = useState('');

  useEffect(() => {
    onResultRef.current = onResult;
  });

  useEffect(
    () => () => {
      scannerRef.current?.destroy();
      scannerRef.current = null;
    },
    [],
  );

  async function start() {
    const video = videoRef.current;
    if (!video) return;
    setState('starting');
    setDetail('');
    try {
      const { default: QrScanner } = await import('qr-scanner');
      if (!(await QrScanner.hasCamera())) {
        setState('no-camera');
        return;
      }
      const scanner = new QrScanner(
        video,
        (result) => {
          scanner.stop();
          setState('idle');
          onResultRef.current(result.data);
        },
        { preferredCamera: 'environment', maxScansPerSecond: 5, returnDetailedScanResult: true },
      );
      scannerRef.current?.destroy();
      scannerRef.current = scanner;
      await scanner.start();
      setState('scanning');
    } catch (e) {
      setState(scannerProblem(e));
      setDetail(e instanceof Error ? e.name || e.message : String(e));
      if (isStaleVersionError(e) && !reloadForNewVersion()) setState('failed');
    }
  }

  function stop() {
    scannerRef.current?.stop();
    setState('idle');
  }

  const message: Record<ScannerState, string> = {
    idle: 'Scan the group QR code',
    starting: 'Starting camera…',
    scanning: 'Point the camera at the group QR code',
    denied: 'Camera access is blocked. Allow it in your browser settings, or paste the ID below.',
    'no-camera': 'No camera found on this device. Paste the ID below.',
    busy: 'The camera is busy in another app. Close that app, then try again.',
    insecure: 'The camera only works on the https:// address of Evenly. Paste the ID below.',
    updating: 'Getting the latest version of Evenly…',
    failed: "Couldn't start the camera. Paste the ID below instead.",
  };

  return (
    <div className="relative flex h-[280px] flex-col items-center justify-center gap-4 overflow-hidden rounded-card bg-ink px-6 text-center">
      {/*
        The video must never be display:none or visibility:hidden. If it is when the scanner
        starts, qr-scanner "fixes" it for Safari by forcing width 0, height 0 and opacity 0 on
        the element for good, so the camera runs but nobody sees it (black box). Only fade it.
      */}
      <video
        ref={videoRef}
        muted
        playsInline
        aria-hidden="true"
        className={cn(
          'absolute inset-0 size-full object-cover transition-opacity',
          state === 'scanning' ? 'opacity-100' : 'opacity-0',
        )}
      />
      <div aria-hidden="true" className="relative size-[190px]">
        {[
          'top-0 left-0 border-t-4 border-l-4 rounded-tl-xl',
          'top-0 right-0 border-t-4 border-r-4 rounded-tr-xl',
          'bottom-0 left-0 border-b-4 border-l-4 rounded-bl-xl',
          'bottom-0 right-0 border-b-4 border-r-4 rounded-br-xl',
        ].map((c) => (
          <span key={c} className={`absolute size-7 border-primary-tint ${c}`} />
        ))}
        {state !== 'scanning' && (
          <span className="absolute inset-0 flex items-center justify-center text-primary-tint/80">
            <Icon name="qrCode" size={40} />
          </span>
        )}
      </div>
      <p role="status" className="relative text-small text-white/80">
        {message[state]}
        {state === 'failed' && detail && (
          <span className="mt-1 block text-caption text-white/60">Error: {detail}</span>
        )}
      </p>
      {state === 'scanning' ? (
        <button
          type="button"
          onClick={stop}
          className="relative min-h-11 rounded-full bg-white/15 px-5 text-small font-semibold text-white"
        >
          Stop camera
        </button>
      ) : (
        state !== 'no-camera' &&
        state !== 'updating' && (
          <button
            type="button"
            onClick={() => void start()}
            disabled={state === 'starting'}
            className="relative min-h-11 rounded-full bg-primary px-5 text-small font-semibold text-white disabled:opacity-60"
          >
            {state === 'idle' ? 'Tap to scan' : 'Try again'}
          </button>
        )
      )}
    </div>
  );
}
