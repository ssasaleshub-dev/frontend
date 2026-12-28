import React, { useState } from 'react';
import type { StaffPerson } from '../utils/staffList';

const initials = (s: string) =>
  s
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0].toUpperCase())
    .join('') || '?';

const Woman = () => (
  <>
    <rect width="40" height="40" fill="#fbdde5" />
    <path d="M9 31C7 13 12 5 20 5s13 8 11 26z" fill="#4a2f27" />
    <path d="M5 40c1-8 7-11 15-11s14 3 15 11z" fill="#d65b86" />
    <path d="M16.5 22h7v7.5a3.5 3.5 0 0 1-7 0z" fill="#e5ae88" />
    <ellipse cx="20" cy="18" rx="6.8" ry="7.8" fill="#f3c6a3" />
    <path d="M12.5 18C12 10 16 7.500 20 7.500S28 10 27.500 18c-1.500-4-4-6-7-6.500-2 3-5 4.500-8 6.500z" fill="#4a2f27" />
  </>
);

const Man = () => (
  <>
    <rect width="40" height="40" fill="#d5e5fa" />
    <path d="M5 40c1-8 7-11 15-11s14 3 15 11z" fill="#3f73b8" />
    <path d="M16.500 22h7v7.500a3.500 3.500 0 0 1-7 0z" fill="#dba27b" />
    <ellipse cx="20" cy="17.500" rx="7.200" ry="8" fill="#efbf9a" />
    <path d="M12 17C10.500 9 15 5.500 20.500 5.500S29.500 9 28 17c-.8-2-1.200-3.500-2-5-3.500 1-8 1-11.500-.5-1.300 1.500-1.900 3.500-2.500 5.500z" fill="#2f2622" />
  </>
);

/** The person's own photo; without one a drawn face: woman for staff, man for admin. Unknown people get their initials. */
const UserAvatar: React.FC<{ person?: Partial<StaffPerson>; name: string; size?: number }> = ({ person, name, size = 22 }) => {
  const [brokenUrl, setBrokenUrl] = useState<string>();
  const box = { width: size, height: size };
  if (person?.imageUrl && person.imageUrl !== brokenUrl) {
    return (
      <img
        src={person.imageUrl}
        alt=""
        loading="lazy"
        style={box}
        onError={() => setBrokenUrl(person.imageUrl)}
        className="shrink-0 rounded-full object-cover"
      />
    );
  }
  if (!person) {
    return (
      <i
        aria-hidden="true"
        style={{ ...box, fontSize: size * 0.42 }}
        className="inline-flex shrink-0 items-center justify-center rounded-full bg-slate-900 font-bold not-italic text-white"
      >
        {initials(name)}
      </i>
    );
  }
  return (
    <svg aria-hidden="true" viewBox="0 0 40 40" style={box} className="shrink-0 rounded-full" data-avatar={person.admin ? 'man' : 'woman'}>
      {person.admin ? <Man /> : <Woman />}
    </svg>
  );
};

export default UserAvatar;
