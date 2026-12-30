import AiMark from './AiMark';
import type { CallTextState } from '../../hooks/useCallTexts';

const SAYS: Partial<Record<CallTextState, string>> = {
  WAITING: 'Text comes by itself, waiting for its turn',
  WRITING: 'Writing the text…',
  LIMIT: 'Free limit used up for now, tried again by itself',
  RETRY: 'Did not work, tried again by itself in some minutes',
  FAILED: 'Did not work',
  EMPTY: 'No speech found',
  SKIPPED: 'No text: file type not supported or call too long',
  DONE: 'Text is in Notes',
  OFF: 'Not switched on, on the server',
  ERROR: 'Could not reach the server, try again',
};

/** Under a recording: has what was said written down in the Notes, and tells how far it is. */
export default function CallTextButton({ state, onAsk }: { state?: CallTextState; onAsk: () => void }) {
  if (!state) return null;
  const canAsk = !['DONE', 'SKIPPED', 'WRITING'].includes(state);
  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-slate-500 md:ml-auto md:flex-row-reverse">
      {canAsk && (
        <button type="button" onClick={onAsk} className="ai-button">
          <AiMark size={20} />
          Get text
        </button>
      )}
      <span role="status" className="inline-flex items-center gap-2">
        {state === 'WRITING' && <AiMark size={20} className="ai-mark-busy" />}
        {SAYS[state] || ''}
      </span>
    </div>
  );
}
