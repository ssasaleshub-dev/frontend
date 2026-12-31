import React, { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useAuth } from '../../context/AuthContext';
import { toISTDateKey } from '../../utils/dateTimeUtils';

/** Each wish is shown only on its days (India date). For the next festival, add one here. */
const WISHES = [
  {
    from: '2027-01-01',
    to: '2027-01-02',
    words: ['Happy', 'New Year'],
    big: '2027',
    message: 'Wishing you good health, happiness and success',
  },
];

const today = toISTDateKey(new Date());
// Only on the website, not in the Android app
const WISH = Capacitor.isNativePlatform() ? undefined : WISHES.find((w) => w.from <= today && today <= w.to);

// Loaded only on the days of a wish; if it cannot load, there is just no wish
const WishPage = React.lazy(() => import('./WishPage').catch(() => ({ default: () => null })));

/** Shows the wish of the day over the website when it opens: one time per session for each user. */
export default function FestivalWish() {
  const { user, isAuthenticated } = useAuth();
  const login = isAuthenticated ? user?.login : '';
  const shown = `ssa_wish_shown:${login}`;
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (WISH && login && !sessionStorage.getItem(shown)) setOpen(true);
  }, [login, shown]);

  // Counts as shown only when it was really on the screen
  const close = () => {
    sessionStorage.setItem(shown, '1');
    setOpen(false);
  };

  if (!WISH || !open) return null;
  return (
    <React.Suspense fallback={null}>
      <WishPage {...WISH} name={user?.firstName || user?.login || ''} onClose={close} />
    </React.Suspense>
  );
}
