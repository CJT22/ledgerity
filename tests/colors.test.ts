import { describe, expect, it } from 'vitest';
import {
  accentName,
  CORE_COLORS,
  hardToSeeIn,
  hexToHsv,
  hsvToHex,
  markOnAccent,
  normalizeHex,
  PRESET_COLORS,
} from '../client/src/components/colors/palette';

describe('accent colours', () => {
  it('reads hex codes in the usual forms', () => {
    expect(normalizeHex('#3B82F6')).toBe('#3b82f6');
    expect(normalizeHex('3b82f6')).toBe('#3b82f6');
    expect(normalizeHex(' #38f ')).toBe('#3388ff');
    expect(normalizeHex('#3b82f')).toBeNull();
    expect(normalizeHex('blue')).toBeNull();
    expect(normalizeHex('')).toBeNull();
  });

  it('turns every preset into HSV and back unchanged', () => {
    for (const { hex } of PRESET_COLORS) expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    for (const hex of ['#000000', '#ffffff', '#808080', '#ff0000', '#00ff00', '#0000ff']) {
      expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    }
  });

  it('keeps the original seven colours among the presets, each with a name', () => {
    const presets = PRESET_COLORS.map((c) => c.hex);
    for (const c of CORE_COLORS) expect(presets).toContain(c);
    expect(new Set(presets).size).toBe(presets.length);
    expect(accentName('#14B8A6')).toBe('Teal');
    expect(accentName('#123abc')).toBe('Custom #123ABC');
  });

  it('finds every preset readable in both themes', () => {
    for (const { hex, name } of PRESET_COLORS) {
      expect(hardToSeeIn(hex), name).toEqual({ light: false, dark: false });
    }
  });

  it('draws a dark check mark on light accents and keeps white on the original seven', () => {
    for (const c of CORE_COLORS) expect(markOnAccent(c), c).toBe('#ffffff');
    expect(markOnAccent('#eab308')).toBe('#0f172a'); // yellow
    expect(markOnAccent('#84cc16')).toBe('#0f172a'); // lime
    expect(markOnAccent('#ffffff')).toBe('#0f172a');
    expect(markOnAccent('#111111')).toBe('#ffffff');
    expect(markOnAccent('nonsense')).toBe('#ffffff');
  });

  it('flags colours that blend into the card in one theme', () => {
    expect(hardToSeeIn('#000000')).toEqual({ light: false, dark: true });
    expect(hardToSeeIn('#1e3a8a')).toEqual({ light: false, dark: true });
    expect(hardToSeeIn('#ffffff')).toEqual({ light: true, dark: false });
    expect(hardToSeeIn('#fde047')).toEqual({ light: true, dark: false });
    expect(hardToSeeIn('not a colour')).toEqual({ light: false, dark: false });
  });
});
