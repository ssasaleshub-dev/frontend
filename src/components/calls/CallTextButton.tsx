import type { CallTextState } from '../../hooks/useCallTexts';

const SAYS: Partial<Record<CallTextState, string>> = {
  WAITING: 'Text comes by itself, waiting for its turn',
  WRITING: 'Writing the text…',
  LIMIT: 'Free limit used up for now, tried again by itself',
  RETRY: 'Did not work, tried again by itself in some minutes',
  FAILED: 'Did not work',
  EMPTY: 'No speech found',
  DELETED: 'Text was deleted',
  SKIPPED: 'No text: file type not supported or call too long',
  DONE: 'Text is in Notes',
  OFF: 'Not switched on, on the server',
  ERROR: 'Could not reach the server, try again',
};

/** Under a recording: has what was said written down in the Notes, and tells how far it is. */
export default function CallTextButton({ state, onAsk }: { state?: CallTextState; onAsk: () => void }) {
  if (!state) return null;
  if (state === 'WRITING') {
    return (
      <div role="status" className="ai-writing ml-5">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <defs>
            <linearGradient id="ai-star" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#4285f4" />
              <stop offset=".5" stopColor="#9b5de5" />
              <stop offset="1" stopColor="#f15b8a" />
            </linearGradient>
          </defs>
          <path fill="url(#ai-star)" d="M12 1.5c.9 5.8 4.7 9.6 10.5 10.5-5.8.9-9.6 4.7-10.5 10.5C11.1 16.7 7.3 12.9 1.5 12 7.3 11.1 11.1 7.3 12 1.5Z" />
        </svg>
        <span>{SAYS.WRITING}</span>
        <i />
        <i />
      </div>
    );
  }
  const canAsk = !['DONE', 'SKIPPED'].includes(state);
  return (
    <div className="ml-5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-slate-500">
      {canAsk && (
        <button
          type="button"
          onClick={onAsk}
          className="px-3 py-1.5 text-[13px] font-medium bg-white border border-slate-300 rounded text-slate-700 hover:bg-slate-50 cursor-pointer"
        >
          Get text
        </button>
      )}
      <span role="status">{SAYS[state] || ''}</span>
    </div>
  );
}
