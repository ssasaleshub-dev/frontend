import type { CallTextState } from '../../hooks/useCallTexts';

const SAYS: Partial<Record<CallTextState, string>> = {
  WAITING: 'Text comes by itself, waiting for its turn',
  WRITING: 'Writing the text…',
  LIMIT: 'Free limit used up for now, tried again by itself',
  RETRY: 'Did not work, tried again by itself in some minutes',
  FAILED: 'Did not work',
  EMPTY: 'No speech found',
  DELETED: 'Text was deleted',
  SKIPPED: 'No text: file type not supported, over 30 minutes or over 25 MB',
  DONE: 'Text is in Notes',
  OFF: 'Not switched on: the server has no Groq key',
  ERROR: 'Could not reach the server, try again',
};

/** Under a recording: has what was said written down in the Notes, and tells how far it is. */
export default function CallTextButton({ state, onAsk }: { state?: CallTextState; onAsk: () => void }) {
  if (!state) return null;
  const canAsk = !['WRITING', 'DONE', 'SKIPPED'].includes(state);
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
