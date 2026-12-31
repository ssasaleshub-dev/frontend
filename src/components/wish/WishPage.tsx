import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import brandLogo from '../../assets/brand-logo.jpg';
import './wish.css';

const SHOWN_MS = 6000;

const css = (values: Record<string, string | number>) => values as CSSProperties;

interface WishPageProps {
  words: string[];
  /** Under the words: the year */
  big: string;
  message: string;
  /** Who is signed in: the largest of all */
  name: string;
  onClose: () => void;
}

/** A wish over the whole screen. Closes by itself after 6 seconds, or at once with Skip. */
export default function WishPage({ words, big, message, name, onClose }: WishPageProps) {
  const [playing, setPlaying] = useState(false);
  const close = useRef(onClose);
  close.current = onClose;

  // The 6 seconds start when the start logo is gone and the wish can be seen
  useEffect(() => {
    const start = () => {
      // The start logo is part of the page (index.html)
      if (document.querySelector('#ssa-initial-splash:not(.splash-done)')) {
        timer = window.setTimeout(start, 50);
        return;
      }
      setPlaying(true);
      timer = window.setTimeout(() => close.current(), SHOWN_MS);
    };
    let timer = window.setTimeout(start);
    return () => window.clearTimeout(timer);
  }, []);

  return createPortal(
    <section className={`wish ${playing ? 'is-playing' : ''}`} aria-label={[...words, big, name].join(' ')}>
      <FlowerColors />
      {/* A small 3D world: everything inside stands at its own distance, and the camera moves */}
      <div className="wish-garden">
        <FlowerBeds edge="top" />
        <FlowerBeds edge="bottom" />
      </div>
      <div className="wish-camera">
        <div className="wish-text">
          <p className="wish-from">
            <img src={brandLogo} alt="" />
            SSA Sales Hub
          </p>
          <div className="wish-words" aria-hidden="true">
            {words.map((word, i) => (
              <ThickWord key={word} text={word} firstColor={i * 5} at={0.1 + i * 0.16} />
            ))}
          </div>
          <div className="wish-big" aria-hidden="true">
            {Array.from(big, (digit, i) => (
              <ThickWord key={i} text={digit} firstColor={[1, 5, 4, 0][i % 4]} at={0.42 + i * 0.12} tilt={[-5, 3, -3, 5][i % 4]} />
            ))}
          </div>
          {name && (
            <div className="wish-name" style={css({ '--letters': Math.max(4, name.length * (/[^\u0000-\u024f]/.test(name) ? 1.3 : 1)) })}>
              <ThickWord text={name} firstColor={1} at={0.75} />
            </div>
          )}
          <p className="wish-message">{message}</p>
        </div>
      </div>
      <button type="button" className="wish-skip" onClick={onClose}>
        Skip
      </button>
    </section>,
    document.body
  );
}

/* ---------- Thick letters ---------- */

const COLORS = ['#f58220', '#ffd21f', '#a8e23c', '#ff74c4', '#fff0b3', '#f23d84'];
const TILTS = [-4, 3, -2, 4, -3, 2];

/** How far back (em) the slices stand that make the letters thick */
const SLICES = [-0.2, -0.165, -0.13, -0.095, -0.06, -0.025];

/** Whole letters: in Tamil one letter can be several characters */
const lettersOf = (text: string): string[] =>
  'Segmenter' in Intl ? Array.from(new Intl.Segmenter().segment(text), (s) => s.segment) : Array.from(text);

function ThickWord({ text, firstColor, at, tilt = 0 }: { text: string; firstColor: number; at: number; tilt?: number }) {
  const letters = lettersOf(text).map((letter, i) => (
    <b key={i} style={css({ '--c': COLORS[(firstColor + i) % COLORS.length], '--tilt': `${tilt || TILTS[i % TILTS.length]}deg` })}>
      {letter}
    </b>
  ));
  return (
    <span className="wish-word" style={css({ '--at': `${at}s` })}>
      <span className="wish-slice is-shadow">{letters}</span>
      {SLICES.map((z) => (
        <span key={z} className="wish-slice is-side" style={css({ '--z': `${z}em` })}>
          {letters}
        </span>
      ))}
      {/* The front in three coats, each a little thinner: that rounds the edge */}
      <span className="wish-slice is-front">
        <span className="wish-coat is-edge">{letters}</span>
        <span className="wish-coat is-rim">{letters}</span>
        <span className="wish-coat is-face">{letters}</span>
      </span>
    </span>
  );
}

/* ---------- Flowers ---------- */

type Kind = 'daisy' | 'gerbera' | 'leaves';
/** Place from the bed's middle and size, in tenths of a flower; turn in degrees */
type Plant = [kind: Kind, x: number, y: number, size: number, turn: number];

const CORNER: Plant[] = [
  ['leaves', 8, 4.6, 9, 104],
  ['leaves', 3, 8.2, 8, 168],
  ['gerbera', 9.6, 0.4, 6, 0],
  ['daisy', 1.6, 1.2, 12.5, 8],
  ['daisy', 7.6, 5, 4.6, 0],
];
const MIDDLE: Plant[] = [
  ['leaves', -6.6, 2.6, 9, -112],
  ['leaves', 6.6, 2.6, 9, 112],
  ['daisy', 0, 0, 14, 0],
  ['gerbera', 0, 0, 7.4, 0],
];
const SMALL: Plant[] = [
  ['leaves', 4.4, 2, 8, 118],
  ['daisy', 0, 1.4, 7, 0],
  ['gerbera', -5, 0, 5, 0],
];

function FlowerBeds({ edge }: { edge: 'top' | 'bottom' }) {
  const down = edge === 'top' ? 1 : -1;
  const bed = (name: string, plants: Plant[], across: number, start: number) => (
    <div className={`wish-bed is-${edge} is-${name}`}>
      {plants.map(([kind, x, y, size, turn], i) => (
        <span
          key={i}
          className="wish-plant"
          style={css({
            left: `${x * across}em`,
            top: `${y * down}em`,
            '--w': `${size}em`,
            // Leaves point the other way at the bottom and on the right side
            '--turn': `${(down > 0 ? turn : 180 - turn) * across}deg`,
            '--at': `${start + i * 0.09}s`,
            '--z': `${(i - 2) * 16}px`,
          })}
        >
          {PLANTS[kind]}
        </span>
      ))}
    </div>
  );
  return (
    <div className="wish-beds" aria-hidden="true">
      {bed('left', CORNER, 1, 0)}
      {bed('right', CORNER, -1, 0.12)}
      {bed('quarter-left', SMALL, 1, 0.3)}
      {bed('quarter-right', SMALL, -1, 0.36)}
      {bed('middle', MIDDLE, 1, 0.22)}
    </div>
  );
}

/** One ring of petals around the middle */
function Petals({ count, path, fill, turn = 0, scale = 1 }: { count: number; path: string; fill: string; turn?: number; scale?: number }) {
  return (
    <g fill={fill} stroke="#7a4a10" strokeOpacity="0.16" strokeWidth="1">
      {Array.from({ length: count }, (_, i) => (
        <path key={i} d={path} transform={`rotate(${turn + (360 / count) * i}) scale(${scale})`} />
      ))}
    </g>
  );
}

const DAISY_PETAL = 'M0 -8 C-15 -30 -17 -78 -5 -95 Q0 -99 5 -95 C17 -78 15 -30 0 -8Z';
const THIN_PETAL = 'M0 -8 C-9 -34 -10 -76 0 -97 C10 -76 9 -34 0 -8Z';
const LEAF = 'M0 0 C-17 -14 -16 -42 0 -60 C16 -42 17 -14 0 0Z';

const PLANTS: Record<Kind, ReactNode> = {
  daisy: (
    <svg viewBox="-100 -100 200 200">
      <circle cx="7" cy="12" r="99" fill="url(#wish-shade)" />
      <Petals count={13} path={DAISY_PETAL} fill="url(#wish-cream-low)" turn={14} />
      <Petals count={13} path={DAISY_PETAL} fill="url(#wish-cream)" scale={0.95} />
      <circle r="25" fill="url(#wish-gold)" />
      <circle r="21" fill="none" stroke="#b86a00" strokeOpacity="0.5" strokeWidth="4" strokeDasharray="1.5 4" strokeLinecap="round" />
      <circle r="13" fill="none" stroke="#fff3a6" strokeOpacity="0.75" strokeWidth="3.4" strokeDasharray="1.2 4" strokeLinecap="round" />
    </svg>
  ),
  gerbera: (
    <svg viewBox="-100 -100 200 200">
      <circle cx="7" cy="12" r="98" fill="url(#wish-shade)" />
      <Petals count={24} path={THIN_PETAL} fill="url(#wish-orange-low)" />
      <Petals count={20} path={THIN_PETAL} fill="url(#wish-orange)" turn={9} scale={0.76} />
      <Petals count={16} path={THIN_PETAL} fill="url(#wish-orange)" scale={0.5} />
      <circle r="15" fill="url(#wish-gold)" />
    </svg>
  ),
  leaves: (
    <svg viewBox="-100 -100 200 200">
      <path d="M0 100 C6 40 -6 -10 0 -44" fill="none" stroke="#0b5a35" strokeWidth="4" />
      {[
        [0, -38, 0], [-1, -6, -52], [-1, -6, 52], [1, 34, -58], [1, 34, 58], [2, 72, -64], [2, 72, 64],
      ].map(([x, y, turn], i) => (
        <g key={i} transform={`translate(${x} ${y}) rotate(${turn})`}>
          <path d={LEAF} fill={i % 2 ? 'url(#wish-leaf)' : 'url(#wish-leaf-light)'} />
          <path d="M0 -4 V-52" stroke="#e9ffd9" strokeOpacity="0.45" strokeWidth="1.6" />
        </g>
      ))}
    </svg>
  ),
};

/** Shared by all flowers */
function FlowerColors() {
  const petal = (id: string, inside: string, middle: string, tip: string) => (
    <radialGradient id={id} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="100">
      <stop offset="0.16" stopColor={inside} />
      <stop offset="0.5" stopColor={middle} />
      <stop offset="1" stopColor={tip} />
    </radialGradient>
  );
  const leaf = (id: string, from: string, to: string) => (
    <linearGradient id={id} x1="0" x2="1">
      <stop offset="0.48" stopColor={from} />
      <stop offset="0.52" stopColor={to} />
    </linearGradient>
  );
  return (
    <svg width="0" height="0" className="wish-colors" aria-hidden="true">
      <defs>
        {petal('wish-cream', '#d9b36a', '#fdf1d2', '#fffdf6')}
        {petal('wish-cream-low', '#c49a52', '#ecd9ac', '#f8ebcb')}
        {petal('wish-orange', '#b93a06', '#f3702a', '#ff9c56')}
        {petal('wish-orange-low', '#a33204', '#dd5716', '#f5813c')}
        <radialGradient id="wish-gold" cx="0.4" cy="0.35" r="0.7">
          <stop offset="0" stopColor="#ffe45c" />
          <stop offset="1" stopColor="#ef9a00" />
        </radialGradient>
        <radialGradient id="wish-shade">
          <stop offset="0.55" stopColor="#00351d" stopOpacity="0.5" />
          <stop offset="1" stopColor="#00351d" stopOpacity="0" />
        </radialGradient>
        {leaf('wish-leaf', '#2f9b57', '#1f8147')}
        {leaf('wish-leaf-light', '#9fd68a', '#82c273')}
      </defs>
    </svg>
  );
}
