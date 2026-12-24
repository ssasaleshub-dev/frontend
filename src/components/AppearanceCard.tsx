import React, { useState } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import {
  THEMES,
  applyGlass,
  applyMode,
  applyTheme,
  getSavedGlass,
  getSavedMode,
  getSavedThemeId,
  type ColorMode,
  type GlassStyle,
} from '../theme/appTheme';

/** A tiny picture of the app window, used as the picker for each choice */
function Mini({ kind, accent }: { kind: ColorMode | GlassStyle; accent: string }) {
  const light = { page: '#f4f5f7', card: '#ffffff', bar: '#d9dde3', side: '#0d1627' };
  const dark = { page: '#0d0f13', card: '#1a1d23', bar: '#3a404b', side: '#0d1627' };
  const pane = (p: typeof light, side: string) => (
    <span style={{ display: 'flex', width: '100%', height: '100%', background: p.page }}>
      <span style={{ width: '26%', background: side }} />
      <span style={{ flex: 1, padding: 6, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span style={{ height: 5, width: '55%', borderRadius: 3, background: p.bar }} />
        <span style={{ flex: 1, borderRadius: 5, background: p.card }} />
        <span style={{ height: 6, width: '40%', borderRadius: 3, background: accent }} />
      </span>
    </span>
  );
  let inner: React.ReactNode;
  if (kind === 'light') inner = pane(light, light.side);
  else if (kind === 'dark') inner = pane(dark, dark.side);
  else if (kind === 'auto')
    inner = (
      <span style={{ display: 'flex', width: '100%', height: '100%' }}>
        <span style={{ width: '50%', overflow: 'hidden' }}>{pane(light, light.side)}</span>
        <span style={{ width: '50%', overflow: 'hidden', direction: 'rtl' }}>
          <span style={{ display: 'block', width: '200%', height: '100%', marginLeft: '-100%', direction: 'ltr' }}>{pane(dark, dark.side)}</span>
        </span>
      </span>
    );
  else
    inner = pane(
      light,
      kind === 'clear'
        ? 'linear-gradient(180deg, rgba(255,255,255,.35), rgba(13,22,39,.9) 45%)'
        : `linear-gradient(170deg, color-mix(in srgb, ${accent} 60%, #0b1020), color-mix(in srgb, ${accent} 28%, #060912))`
    );
  return <span style={{ display: 'block', width: 92, height: 60, borderRadius: 10, overflow: 'hidden', border: '1px solid rgba(0,0,0,.12)' }}>{inner}</span>;
}

function Choice({ on, label, onClick, children }: { on: boolean; label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'center' }}>
      <span style={{ display: 'block', padding: 3, borderRadius: 13, border: `2px solid ${on ? 'var(--ios-blue, #007aff)' : 'transparent'}` }}>{children}</span>
      <span style={{ display: 'block', marginTop: 4, fontSize: 12, fontWeight: on ? 700 : 500, color: 'var(--text, #172B4D)' }}>{label}</span>
    </button>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', padding: '14px 0', borderTop: '1px solid var(--line, #e3e6ea)' }}>
      <div style={{ minWidth: 140, flex: '1 1 140px' }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text, #172B4D)' }}>{title}</div>
        {hint && <div style={{ fontSize: 12, color: 'var(--muted, #65676b)', marginTop: 2 }}>{hint}</div>}
      </div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>{children}</div>
    </div>
  );
}

/** Profile card: Light / Dark mode, Liquid Glass side panel and accent colour, like the macOS Appearance settings. */
export default function AppearanceCard({ alwaysOpen = false }: { alwaysOpen?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const open = alwaysOpen || expanded;
  const [mode, setMode] = useState<ColorMode>(getSavedMode());
  const [glass, setGlass] = useState<GlassStyle>(getSavedGlass());
  const [color, setColor] = useState(getSavedThemeId());
  const accent = THEMES.find((t) => t.id === color)?.accent || '#007aff';

  return (
    <section className="card sec">
      <div className="hd" style={{ cursor: alwaysOpen ? 'default' : 'pointer', borderBottom: open ? undefined : 'none' }} onClick={() => setExpanded((o) => !o)}>
        <h3>Appearance</h3>
        {!alwaysOpen && (
          <button type="button" className="lk" aria-expanded={open} aria-label="Show appearance options">
            <ChevronDown size={18} style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform .2s' }} />
          </button>
        )}
      </div>
      {open && (
        <div className="bd">
          <Row title="Appearance">
            {(['auto', 'light', 'dark'] as ColorMode[]).map((m) => (
              <Choice key={m} on={mode === m} label={m === 'auto' ? 'Auto' : m === 'light' ? 'Light' : 'Dark'} onClick={() => { applyMode(m); setMode(m); }}>
                <Mini kind={m} accent={accent} />
              </Choice>
            ))}
          </Row>

          <Row title="Liquid Glass" hint="Choose your preferred look for the side panel.">
            {(['clear', 'tinted'] as GlassStyle[]).map((g) => (
              <Choice key={g} on={glass === g} label={g === 'clear' ? 'Clear' : 'Tinted'} onClick={() => { applyGlass(g); setGlass(g); }}>
                <Mini kind={g} accent={accent} />
              </Choice>
            ))}
          </Row>

          <Row title="Color" hint="Buttons, links and highlights across the app.">
            {THEMES.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-label={t.name}
                title={t.name}
                aria-pressed={color === t.id}
                onClick={() => { applyTheme(t.id); setColor(t.id); }}
                style={{ width: 26, height: 26, borderRadius: '50%', border: color === t.id ? '2px solid var(--card, #fff)' : '2px solid transparent', outline: color === t.id ? `2px solid ${t.accent}` : 'none', background: t.accent, display: 'grid', placeItems: 'center', cursor: 'pointer', padding: 0 }}
              >
                {color === t.id && <Check size={13} color="#fff" />}
              </button>
            ))}
          </Row>
        </div>
      )}
    </section>
  );
}
