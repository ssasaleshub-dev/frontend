import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { saveUserSetting, userSettingsLoaded } from '../../services/userSettings';

/**
 * Short first-time guide for the "Customize" button. It comes back on every visit until the person
 * presses "OK, I understand" ("Not now" hides it for one day); the answer is kept on their account, so it is not shown on another device either.
 */
const SETTING_KEY = 'leads_customize_guide';
const storageKey = (login: string) => `ssa_leads_customize_guide:${login}`;

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/** 'done' = never again; a number = "Not now", stay away until that time; null = not answered yet */
type Answer = 'done' | number | null;

const toAnswer = (raw: unknown): Answer => (raw === 'done' ? 'done' : Number(raw) > 0 ? Number(raw) : null);

function readAnswer(login: string): Answer {
  try {
    return toAnswer(localStorage.getItem(storageKey(login)));
  } catch {
    return null;
  }
}

function keepAnswer(login: string, answer: Answer) {
  try {
    localStorage.setItem(storageKey(login), String(answer));
  } catch {
    // Storage blocked: the account still remembers it
  }
}

/** Brings the answer saved on the account to this device (or sends this device's answer if it never arrived). */
export function importCustomizeGuide(login: string, saved: unknown): void {
  const account = toAnswer(saved);
  const here = readAnswer(login);
  const newest: Answer =
    account === 'done' || here === 'done' ? 'done' : Math.max(account || 0, here || 0) || null;
  if (newest === null) return;
  if (newest !== here) keepAnswer(login, newest);
  if (newest !== account) saveUserSetting(SETTING_KEY, newest);
}

/** Whether the guide should be on screen. Waits for the account's settings so it never flashes up by mistake. */
export function useCustomizeGuide(login: string): { show: boolean; finish: () => void; later: () => void } {
  const [show, setShow] = useState(false);

  useEffect(() => {
    const check = () => {
      const answer = readAnswer(login);
      setShow(Boolean(login) && userSettingsLoaded() && answer !== 'done' && Date.now() >= (answer || 0));
    };
    check();
    window.addEventListener('ssa-settings-loaded', check);
    return () => window.removeEventListener('ssa-settings-loaded', check);
  }, [login]);

  const answerWith = (answer: Answer) => {
    setShow(false);
    keepAnswer(login, answer);
    saveUserSetting(SETTING_KEY, answer);
  };
  return { show, finish: () => answerWith('done'), later: () => answerWith(Date.now() + ONE_DAY_MS) };
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const CARD_WIDTH = 290;
const GAP = 12;

/** Dims the page except for the target and explains it in two steps. */
export const CustomizeGuide: React.FC<{
  step: 1 | 2;
  /** Step 1: the button. Step 2: the open list. */
  targetRef: React.RefObject<HTMLElement | null>;
  onNext: () => void;
  onBack: () => void;
  onLater: () => void;
  onDone: () => void;
}> = ({ step, targetRef, onNext, onBack, onLater, onDone }) => {
  const [box, setBox] = useState<Box | null>(null);
  const mainButton = useRef<HTMLButtonElement | null>(null);

  // Follow the target while the page loads, scrolls or is resized
  useLayoutEffect(() => {
    let frame = 0;
    let last = '';
    const follow = () => {
      const r = targetRef.current?.getBoundingClientRect();
      const next = r && r.width > 0 ? { left: r.left - 5, top: r.top - 5, right: r.right + 5, bottom: r.bottom + 5 } : null;
      const key = JSON.stringify([next, window.innerWidth, window.innerHeight]);
      if (key !== last) {
        last = key;
        setBox(next);
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [step, targetRef]);

  const visible = Boolean(box);
  useEffect(() => {
    if (visible) mainButton.current?.focus({ preventScroll: true });
  }, [step, visible]);

  if (!box) return null;

  const besides = step === 2 && box.left >= CARD_WIDTH + GAP * 2;
  const card: React.CSSProperties = besides
    ? { left: box.left - CARD_WIDTH - GAP, top: box.top }
    : {
        left: Math.max(GAP, Math.min(box.right - CARD_WIDTH, window.innerWidth - CARD_WIDTH - GAP)),
        top: Math.min(box.bottom + GAP, window.innerHeight - 190),
      };
  const dim = 'fixed bg-slate-900/45';

  return createPortal(
    <div className="fixed inset-0 z-[90] pointer-events-none">
      {/* Four sides around the target, so the target itself can still be used */}
      <div className="pointer-events-auto">
        <div className={dim} style={{ left: 0, right: 0, top: 0, height: Math.max(0, box.top) }} />
        <div className={dim} style={{ left: 0, right: 0, top: box.bottom, bottom: 0 }} />
        <div className={dim} style={{ left: 0, width: Math.max(0, box.left), top: box.top, height: box.bottom - box.top }} />
        <div className={dim} style={{ left: box.right, right: 0, top: box.top, height: box.bottom - box.top }} />
      </div>
      <div
        role="dialog"
        aria-labelledby="customize-guide-title"
        aria-describedby="customize-guide-text"
        className="pointer-events-auto fixed rounded-xl bg-white p-4 shadow-xl"
        style={{ ...card, width: CARD_WIDTH }}
      >
        <h3 id="customize-guide-title" className="text-[15px] font-semibold text-slate-900">
          {step === 1 ? 'Show only what you need' : 'Tick to show, untick to hide'}
        </h3>
        <p id="customize-guide-text" className="mt-1.5 text-[13px] leading-5 text-slate-600">
          {step === 1
            ? 'Use Customize to choose which filters and columns you see on this page.'
            : 'Try it now. Your choice is saved for you only, and you can change it any time. “Show all” brings everything back.'}
        </p>
        <div className="mt-4 flex items-center justify-between">
          <button
            type="button"
            onClick={step === 1 ? onLater : onBack}
            className="h-9 text-[13px] font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            {step === 1 ? 'Not now' : 'Back'}
          </button>
          <button
            ref={mainButton}
            type="button"
            onClick={step === 1 ? onNext : onDone}
            className="h-9 rounded-lg bg-blue-600 px-4 text-[13px] font-semibold text-white hover:bg-blue-700 cursor-pointer"
          >
            {step === 1 ? 'Show me' : 'OK, I understand'}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
