import type { ReactElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, text } from '../../test/render';
import { CAR, CHORES, KITCHEN } from '../../test/today';
import { addable } from '../../lib/adding';
import { AddSheet } from './AddSheet';

// A sheet is a portal into the page; here it is rendered in its place
vi.stubGlobal('document', { body: null });
vi.mock('react-dom', async (original) => ({ ...(await original<object>()), createPortal: (children: ReactElement) => children }));

const sheet = (sources: Parameters<typeof addable>[0]) => render(<AddSheet {...addable(sources)} onClose={() => undefined} />, []);

describe('AddSheet', () => {
  it('asks what to put in, and offers to connect what cannot take anything yet', () => {
    const html = sheet([KITCHEN, { ...CHORES, scopes: ['read', 'tasks'] }, CAR]);
    expect(text(html)).toMatch(/Was möchtest du eintragen\? Einkauf .* Aufgabe .* Mehr/);
    expect(text(html)).not.toContain('Reservierung');
    expect(html).toContain('href="/profile"');
  });

  it('tells two apps of one kind apart by their names', () => {
    const tasks = { ...CHORES, scopes: ['read', 'tasks'] };
    expect(text(sheet([tasks, { ...tasks, id: 15, name: 'Verein' }]))).toContain('Aufgabe machma Aufgabe Verein');
  });

  it('opens the form at once when there is nothing to choose', () => {
    const html = sheet([{ ...KITCHEN, scopes: ['kitchen'], kitchen: null }]);
    expect(html).toContain('<form');
  });

  it('puts something on the shopping list and shows what is on it', () => {
    const kitchen = { ...KITCHEN.kitchen!, shopping: [{ id: 71, text: 'Milch', checked: true }, { id: 72, text: 'Brot' }], shopping_count: 6 };
    const html = render(<AddSheet can={[{ what: 'shopping', source: { ...KITCHEN, kitchen } }]} more={false} onClose={() => undefined} />, []);
    expect(html).toContain('aria-label="Auf die Einkaufsliste setzen"');
    expect(html).toContain('class="row done" aria-pressed="true" data-tick="s1-71"');
    expect(text(html)).toContain('6 Dinge');
    expect(text(html)).toContain('und 5 weitere in kochma');
    expect(html).toContain('href="https://kochma.example.org/g/4/shopping?via=provider&amp;from=home"');
  });
});
