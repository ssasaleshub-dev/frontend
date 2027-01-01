import axiosClient from './axiosClient';

/** How loud a call is: a sign for every tenth of a second, from 0 (silence) to z. Measured by the server, once. */
const known = new Map<string, string>();
let asked = new Map<string, ((wave: string | null) => void)[]>();
const MOST = 100;

/** All players that appear together ask in one request. */
function askAll() {
  const all = [...asked];
  asked = new Map();
  for (let i = 0; i < all.length; i += MOST) {
    const some = all.slice(i, i + MOST);
    axiosClient
      .get<Record<string, string>>('/api/call-waves', { params: { calls: some.map(([id]) => id).join(',') } })
      .catch(() => null)
      .then((waves) => {
        for (const [id, answers] of some) {
          const wave = typeof waves?.[id] === 'string' ? waves[id] : null;
          if (wave) known.set(id, wave);
          answers.forEach((answer) => answer(wave));
        }
      });
  }
}

/** The wave of a call, or null while there is none: then the player shows a plain line. Never fails. */
export function getCallWave(callLogId: string | number): Promise<string | null> {
  const id = String(callLogId);
  const wave = known.get(id);
  if (wave) return Promise.resolve(wave);
  return new Promise((answer) => {
    if (!asked.size) setTimeout(askAll, 30);
    asked.set(id, [...(asked.get(id) || []), answer]);
  });
}
