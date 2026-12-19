import { describe, expect, it } from 'vitest';
import { blankOf, mergePageText, paragraphs } from './page-text';

describe('mergePageText (designed page text, FR-CMS-04)', () => {
  const defaults = {
    seo: { title: 'About', description: 'Who we are' },
    hero: { title: 'Start', show: true, count: 3 },
    chips: ['A', 'B'],
    cards: [{ title: 'One', text: 'First', icon: 'shield' }],
  };

  it('keeps the starting text when nothing is saved or the saved copy is not a page', () => {
    expect(mergePageText(defaults, undefined)).toBe(defaults);
    expect(mergePageText(defaults, null)).toBe(defaults);
    expect(mergePageText(defaults, ['x'])).toBe(defaults);
  });

  it('lays saved fields over the starting text, field by field', () => {
    const merged = mergePageText(defaults, { hero: { title: 'Saved' }, extra: 'ignored' });
    expect(merged.hero).toEqual({ title: 'Saved', show: true, count: 3 });
    expect(merged.seo).toBe(defaults.seo);
    expect(merged).not.toHaveProperty('extra');
  });

  it('ignores saved values of the wrong kind', () => {
    const merged = mergePageText(defaults, {
      hero: { title: 5, show: 'yes', count: Number.NaN },
      chips: 'x',
    });
    expect(merged.hero).toEqual(defaults.hero);
    expect(merged.chips).toBe(defaults.chips);
  });

  it('replaces lists, filling each saved entry out to the first entry’s shape with blanks', () => {
    const merged = mergePageText(defaults, {
      chips: ['C', 3, 'D'],
      cards: [{ title: 'New' }, 'not a card', { title: 'Two', text: 'Second', icon: 'clock' }],
    });
    expect(merged.chips).toEqual(['C', 'D']);
    expect(merged.cards).toEqual([
      { title: 'New', text: '', icon: '' },
      { title: 'Two', text: 'Second', icon: 'clock' },
    ]);
  });

  it('allows an emptied list', () => {
    expect(mergePageText(defaults, { chips: [] }).chips).toEqual([]);
  });
});

describe('page text helpers', () => {
  it('blankOf empties text and lists but keeps switches and numbers', () => {
    expect(blankOf({ a: 'x', b: true, c: 4, d: ['y'], e: { f: 'z' } })).toEqual({
      a: '',
      b: true,
      c: 4,
      d: [],
      e: { f: '' },
    });
  });

  it('paragraphs splits on blank lines', () => {
    expect(paragraphs('One\n\nTwo\n  \nThree')).toEqual(['One', 'Two', 'Three']);
  });
});
