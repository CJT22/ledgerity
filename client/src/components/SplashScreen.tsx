import React, { useEffect, useState } from 'react';
import { LogoMark } from './LogoMark';

/**
 * How long the intro plays once started: the CSS sequence in index.css ends at ~2.05s, then the
 * finished logo and tagline hold for a moment so they can be read before the fade.
 */
const INTRO_MS = 2800;
/** Matches the fade-out transition below. */
const EXIT_MS = 400;

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

/**
 * Full-screen startup splash: the logo builds itself block by block, then the name appears.
 *
 * The intro waits until the tab is visible and has painted once, so it isn't spent while the
 * page is still loading or the tab is in the background. Once it has played and `ready` is true
 * (data loaded, or a load error to show), `onReveal` is called so the app can mount beneath,
 * the splash fades out over it, and `onFinished` follows.
 */
export const SplashScreen: React.FC<{
  ready: boolean;
  onReveal: () => void;
  onFinished: () => void;
}> = ({ ready, onReveal, onFinished }) => {
  const [playing, setPlaying] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const leaving = ready && introDone;

  // Start the animation on a painted, visible page
  useEffect(() => {
    let raf1 = 0;
    let raf2 = 0;
    const start = () => {
      if (document.visibilityState !== 'visible') return;
      document.removeEventListener('visibilitychange', start);
      raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setPlaying(true));
      });
    };
    document.addEventListener('visibilitychange', start);
    start();
    return () => {
      document.removeEventListener('visibilitychange', start);
      cancelAnimationFrame(raf1);
      cancelAnimationFrame(raf2);
    };
  }, []);

  useEffect(() => {
    if (!playing) return;
    // With reduced motion the blocks appear at once, so there is no intro to wait for
    const t = window.setTimeout(() => setIntroDone(true), prefersReducedMotion() ? 0 : INTRO_MS);
    return () => window.clearTimeout(t);
  }, [playing]);

  useEffect(() => {
    if (!leaving) return;
    onReveal();
    const t = window.setTimeout(onFinished, EXIT_MS);
    return () => window.clearTimeout(t);
  }, [leaving, onReveal, onFinished]);

  return (
    <div
      role="status"
      aria-label="Starting Ledgerity"
      className={`splash-screen ${playing ? 'splash-playing' : ''} fixed inset-0 z-[100] flex flex-col items-center justify-center gap-6 bg-slate-50 dark:bg-slate-950 transition-opacity duration-[400ms] ease-out ${
        leaving ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className={`transition-transform duration-[400ms] ease-out ${leaving ? 'scale-105' : 'scale-100'}`}>
        <LogoMark size={112} animated />
      </div>
      <div className="text-center">
        <div className="splash-text splash-text-1 text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          Ledgerity
        </div>
        <div className="splash-text splash-text-2 mt-1 text-sm text-slate-500 dark:text-slate-400">
          Your money, today and ahead
        </div>
      </div>
    </div>
  );
};
