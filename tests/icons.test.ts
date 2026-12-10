import { describe, expect, it } from 'vitest';
import {
  normalizeInitials,
  parseIcon,
  parseIconImageDataUrl,
  referencedImageIds,
  suggestInitials,
} from '@shared/icons';
import { DEFAULT_ICONS } from '@shared/icons';
import { createSeedState } from '@shared/seed';
import { findSymbol } from '../client/src/components/icons/iconSet';
import { INCOME_ICON_SUGGESTIONS } from '../client/src/features/income/incomeLabels';
import { SAVINGS_ICON_SUGGESTIONS } from '../client/src/features/savings/savingsLabels';

describe('icon values', () => {
  it('reads each kind of icon', () => {
    expect(parseIcon('i:car')).toEqual({ kind: 'symbol', name: 'car' });
    expect(parseIcon('t:AB')).toEqual({ kind: 'initials', text: 'AB' });
    expect(parseIcon('img:0123456789abcdef01234567')).toEqual({ kind: 'image', id: '0123456789abcdef01234567' });
    expect(parseIcon('🚗')).toEqual({ kind: 'emoji', emoji: '🚗' });
    expect(parseIcon('👨‍👩‍👧')).toEqual({ kind: 'emoji', emoji: '👨‍👩‍👧' });
  });

  it('rejects broken values', () => {
    for (const v of ['', ' ', 'i:', 'i:Car', 'i:car--x', 't:', 't:ABCD', 't:a b', 'img:xyz', null, undefined]) {
      expect(parseIcon(v as string), String(v)).toBeNull();
    }
  });

  it('makes initials from a name', () => {
    expect(normalizeInitials(' a b!c d ')).toBe('ABC');
    expect(normalizeInitials('ñ1')).toBe('Ñ1');
    expect(suggestInitials('Loan from Sam')).toEqual(['LFS', 'LO', 'L']);
    expect(suggestInitials('Car')).toEqual(['C', 'CA']);
    expect(suggestInitials('   ')).toEqual([]);
  });

  it('accepts only real PNG, WebP and JPEG pictures', () => {
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    expect(parseIconImageDataUrl(png)?.mime).toBe('image/png');
    const webp = `data:image/webp;base64,${Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1').toString('base64')}`;
    expect(parseIconImageDataUrl(webp)?.mime).toBe('image/webp');
    const jpeg = `data:image/jpeg;base64,${Buffer.from('\xff\xd8\xff\xe0\x00\x10JFIF', 'latin1').toString('base64')}`;
    expect(parseIconImageDataUrl(jpeg)?.mime).toBe('image/jpeg');
    // Declared PNG but holds something else
    expect(parseIconImageDataUrl(png.replace('image/png', 'image/jpeg'))).toBeNull();
    expect(parseIconImageDataUrl('data:image/gif;base64,R0lGODlhAQABAAAAACw=')).toBeNull();
  });

  it('finds the pictures a list of icons uses', () => {
    const ids = referencedImageIds(['i:car', 'img:0123456789abcdef01234567', '🚗', 'img:bad']);
    expect([...ids]).toEqual(['0123456789abcdef01234567']);
  });

  it('gives the demo data line icons', () => {
    const seed = createSeedState('2026-11-24');
    const icons = [...seed.expenses, ...seed.incomeSources, ...seed.savingsGoals].map((x) => x.icon);
    expect(icons.every((i) => parseIcon(i)?.kind === 'symbol')).toBe(true);
  });

  it("only uses line icons that are in the app's icon set", () => {
    const seed = createSeedState('2026-11-24');
    const icons = [
      ...[...seed.expenses, ...seed.incomeSources, ...seed.savingsGoals].map((x) => x.icon),
      ...Object.values(DEFAULT_ICONS),
      ...INCOME_ICON_SUGGESTIONS,
      ...SAVINGS_ICON_SUGGESTIONS,
      ...['i:briefcase-business', 'i:store', 'i:chart-line', 'i:coins'], // income kind defaults
    ];
    for (const icon of icons) {
      const p = parseIcon(icon);
      expect(p?.kind === 'symbol' && findSymbol(p.name), icon).toBeTruthy();
    }
  });
});
