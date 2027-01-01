import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { getCallWave } from '../../services/api/callWaves';

const PER_SECOND = 10; // signs in a wave
const STEP = 5; // from bar to bar, in pixels
const HEIGHT = 26;
const PLAYED = '#ffd91a';
const TO_COME = 'rgba(255, 255, 255, 0.55)';
const ECHO = 0.05; // seconds the voice takes from one bar to the next
const PICTURE_MS = 30; // time between two pictures; more would only cost battery

/** The loudness between two measured places, so the bars move softly. */
const loudAt = (levels: number[], seconds: number): number => {
  const at = seconds * PER_SECOND;
  const i = Math.floor(at);
  if (i < 0 || i >= levels.length) return 0;
  const next = levels[i + 1] ?? levels[i];
  return levels[i] + (next - levels[i]) * (at - i);
};

/** The whole call in so many bars, each as high as its part is loud. */
const shapeOf = (levels: number[], bars: number): number[] => {
  const parts = Array.from({ length: bars }, (_, i) => {
    const from = Math.floor((i * levels.length) / bars);
    const part = levels.slice(from, Math.max(from + 1, Math.floor(((i + 1) * levels.length) / bars)));
    return part.reduce((sum, v) => sum + v, 0) / (part.length || 1);
  });
  const most = Math.max(...parts, 0.01);
  return parts.map((v) => (v / most) ** 2);
};

interface VoiceWaveProps {
  callLogId: string | number;
  audioRef: RefObject<HTMLAudioElement | null>;
  playing: boolean;
  time: number;
  duration: number;
}

/**
 * The voice of a call. At rest it shows where in the call it is loud and where nobody speaks. While it plays, the bars move with
 * the voice that is heard: it starts at the place that is playing and runs to both sides. Only the player that plays draws
 * all the time; before the server has measured a call there is a plain line.
 */
export default function VoiceWave({ callLogId, audioRef, playing, time, duration }: VoiceWaveProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [found, setFound] = useState<{ id: string | number; wave: string } | null>(null);
  const wave = found?.id === callLogId ? found.wave : null;
  const levels = useMemo(() => (wave ? Array.from(wave, (sign) => parseInt(sign, 36) / 35 || 0) : null), [wave]);
  const moving = useRef(0); // 0 at rest, 1 while it plays
  const place = useRef(time);
  const redraw = useRef<() => void>(() => {});

  // Asked again when it is played: a new call is measured a minute after it was saved
  useEffect(() => {
    if (wave) return;
    let current = true;
    getCallWave(callLogId).then((w) => {
      if (current && w) setFound({ id: callLogId, wave: w });
    });
    return () => {
      current = false;
    };
  }, [callLogId, wave, playing]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let frame = 0;
    let width = 0;
    let shape: number[] = [];

    const draw = () => {
      const now = playing ? (audioRef.current?.currentTime ?? place.current) : place.current;
      const played = duration > 0 ? (now / duration) * width : 0;
      const heard = moving.current ? levels : null;
      const voice = heard ? loudAt(heard, now) : 0;
      ctx.clearRect(0, 0, width, HEIGHT);
      ctx.lineCap = 'round';
      ctx.lineWidth = 2.5;
      const bars = [new Path2D(), new Path2D()];
      shape.forEach((rest, i) => {
        const x = 2 + i * STEP;
        // What is heard now moves all bars, and runs from the place that is playing to both sides
        const live = heard ? loudAt(heard, now - (Math.abs(x - played) / STEP) * ECHO) * (0.35 + 0.65 * voice) : 0;
        const loud = rest + (live * 0.85 + rest * 0.15 - rest) * moving.current;
        const half = levels ? 0.5 + loud * 11 : 0;
        const bar = bars[x <= played ? 0 : 1];
        bar.moveTo(x, HEIGHT / 2 - half);
        bar.lineTo(x, HEIGHT / 2 + half + 0.01);
      });
      ctx.strokeStyle = PLAYED;
      ctx.stroke(bars[0]);
      ctx.strokeStyle = TO_COME;
      ctx.stroke(bars[1]);
    };

    let drawn = 0;
    const tick = (at: number) => {
      if (at - drawn >= PICTURE_MS) {
        drawn = at;
        moving.current = Math.min(1, Math.max(0, moving.current + (playing ? 0.2 : -0.2)));
        draw();
      }
      if (playing || moving.current > 0) frame = requestAnimationFrame(tick);
    };

    const fit = () => {
      width = canvas.clientWidth;
      const sharp = window.devicePixelRatio || 1;
      canvas.width = width * sharp;
      canvas.height = HEIGHT * sharp;
      ctx.scale(sharp, sharp);
      const bars = Math.max(0, Math.floor((width - 4) / STEP) + 1);
      shape = levels ? shapeOf(levels, bars) : new Array(bars).fill(0);
      draw();
    };

    const size = new ResizeObserver(fit);
    size.observe(canvas);
    fit();
    redraw.current = draw;
    if (still || !levels) moving.current = 0;
    else if (playing || moving.current > 0) frame = requestAnimationFrame(tick);
    return () => {
      size.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [audioRef, levels, playing, duration]);

  useEffect(() => {
    place.current = time;
    redraw.current();
  }, [time]);

  return <canvas ref={canvasRef} aria-hidden="true" />;
}
