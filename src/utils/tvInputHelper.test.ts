import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getTvKeyboardLayout,
  isEditableTextElement,
  resolveTvInputKind,
} from './tvInputHelper.ts';

test('isEditableTextElement allows text/url/password/textarea and rejects checkboxes, buttons, and disabled fields', () => {
  assert.equal(isEditableTextElement({ tagName: 'INPUT', type: 'text', disabled: false, readOnly: false }), true);
  assert.equal(isEditableTextElement({ tagName: 'INPUT', type: 'url', disabled: false, readOnly: false }), true);
  assert.equal(isEditableTextElement({ tagName: 'INPUT', type: 'password', disabled: false, readOnly: false }), true);
  assert.equal(isEditableTextElement({ tagName: 'INPUT', type: 'search', disabled: false, readOnly: false }), true);
  assert.equal(isEditableTextElement({ tagName: 'TEXTAREA', disabled: false, readOnly: false }), true);

  assert.equal(isEditableTextElement({ tagName: 'INPUT', type: 'checkbox', disabled: false, readOnly: false }), false);
  assert.equal(isEditableTextElement({ tagName: 'INPUT', type: 'range', disabled: false, readOnly: false }), false);
  assert.equal(isEditableTextElement({ tagName: 'INPUT', type: 'text', disabled: true, readOnly: false }), false);
  assert.equal(isEditableTextElement({ tagName: 'INPUT', type: 'text', disabled: false, readOnly: true }), false);
  assert.equal(isEditableTextElement({ tagName: 'BUTTON' }), false);
  assert.equal(isEditableTextElement(null), false);
});

test('resolveTvInputKind detects password, number, and IPTV server URL placeholders cleanly', () => {
  assert.equal(
    resolveTvInputKind({ tagName: 'INPUT', type: 'password', placeholder: '••••' } as unknown as HTMLInputElement),
    'password'
  );
  assert.equal(
    resolveTvInputKind({
      tagName: 'INPUT',
      type: 'text',
      placeholder: 'http://serveur.exemple:8080',
    } as unknown as HTMLInputElement),
    'url'
  );
  assert.equal(
    resolveTvInputKind({ tagName: 'INPUT', type: 'text', inputMode: 'numeric', placeholder: '000000' } as unknown as HTMLInputElement),
    'number'
  );
});

test('getTvKeyboardLayout provides IPTV URL shortcuts, uppercase mode, symbols, and compact numpad', () => {
  const urlLayout = getTvKeyboardLayout('abc', 'url');
  assert.ok(urlLayout.shortcuts.includes('http://'));
  assert.ok(urlLayout.shortcuts.includes(':8080'));
  assert.equal(urlLayout.rows[1][0], 'a');

  const upperLayout = getTvKeyboardLayout('ABC', 'text');
  assert.equal(upperLayout.rows[1][0], 'A');

  const numLayout = getTvKeyboardLayout('abc', 'number');
  assert.equal(numLayout.rows.length, 4);
  assert.deepEqual(numLayout.rows[0], ['1', '2', '3']);
});
