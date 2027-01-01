// @ottili/foundation-tui — subpath "./input"
//
// Key decoding.
//
// A terminal delivers bytes, and the same arrow key arrives as three different sequences
// depending on the emulator and its mode. Decoding lives here, once, and produces the same chord
// vocabulary the design catalogue's `keyBinding.chord` uses — which is what lets one key map
// describe both renderers instead of two maps that drift.

export const MODULE_ID = 'ottili.foundation.tui/input' as const;

export interface DecodedKey {
  readonly chord: string;
  readonly bytes: number;
  readonly printable: string | null;
}

const CSI_FINAL: Readonly<Record<string, string>> = Object.freeze({
  A: 'ArrowUp',
  B: 'ArrowDown',
  C: 'ArrowRight',
  D: 'ArrowLeft',
  H: 'Home',
  F: 'End',
  Z: 'Shift+Tab',
});

const TILDE: Readonly<Record<string, string>> = Object.freeze({
  '1': 'Home',
  '2': 'Insert',
  '3': 'Delete',
  '4': 'End',
  '5': 'PageUp',
  '6': 'PageDown',
  '15': 'F5',
  '17': 'F6',
  '18': 'F7',
  '19': 'F8',
  '20': 'F9',
  '21': 'F10',
  '23': 'F11',
  '24': 'F12',
});

/** xterm's modifier encoding: 1 + bit flags for shift, alt and control. */
function modifierPrefix(parameter: string | undefined): string {
  const value = parameter === undefined ? 1 : Number.parseInt(parameter, 10);
  if (!Number.isFinite(value) || value <= 1) return '';
  const bits = value - 1;
  return `${(bits & 4) !== 0 ? 'Ctrl+' : ''}${(bits & 2) !== 0 ? 'Alt+' : ''}${(bits & 1) !== 0 ? 'Shift+' : ''}`;
}

/**
 * Decode one key from the front of a buffer.
 *
 * `bytes` says how much was consumed, so a caller can decode a paste — hundreds of key events
 * arriving as one chunk — without re-scanning. A decoder that returned only the first key and
 * discarded the rest is what makes a pasted command line lose every character after the first,
 * which reads as a dropped-input bug rather than as a parsing one.
 */
export function decodeKey(input: string): DecodedKey | null {
  if (input.length === 0) return null;
  const first = input.charCodeAt(0);

  if (first === 0x1b) {
    if (input.length === 1) return { chord: 'Escape', bytes: 1, printable: null };
    if (input[1] === '[') {
      const match = /^\x1b\[([0-9;]*)([A-Za-z~])/.exec(input);
      if (match !== null) {
        const params = (match[1] ?? '').split(';');
        const final = match[2] ?? '';
        const modifiers = modifierPrefix(params[1]);
        if (final === '~') {
          const name = TILDE[params[0] ?? ''];
          if (name !== undefined) {
            return { chord: `${modifiers}${name}`, bytes: match[0].length, printable: null };
          }
        }
        const name = CSI_FINAL[final];
        if (name !== undefined) {
          const chord = name.startsWith('Shift+') ? name : `${modifiers}${name}`;
          return { chord, bytes: match[0].length, printable: null };
        }
      }
      // An unrecognised CSI sequence is consumed rather than delivered as an Escape followed by
      // its letters. Delivering it would type "[200~" into whatever field has focus, which is
      // exactly the bracketed-paste artefact people report as random text appearing.
      const consumed = /^\x1b\[[0-9;?]*[A-Za-z~]/.exec(input);
      if (consumed !== null)
        return { chord: 'Unknown', bytes: consumed[0].length, printable: null };
      return { chord: 'Escape', bytes: 1, printable: null };
    }
    if (input[1] === 'O') {
      const final = input[2];
      const name = final === undefined ? undefined : CSI_FINAL[final];
      if (name !== undefined) return { chord: name, bytes: 3, printable: null };
      if (final !== undefined && final >= 'P' && final <= 'S') {
        return {
          chord: `F${final.charCodeAt(0) - 'P'.charCodeAt(0) + 1}`,
          bytes: 3,
          printable: null,
        };
      }
    }
    const next = decodeKey(input.slice(1));
    if (next === null) return { chord: 'Escape', bytes: 1, printable: null };
    return { chord: `Alt+${next.chord}`, bytes: next.bytes + 1, printable: null };
  }

  if (first === 0x0d || first === 0x0a) return { chord: 'Enter', bytes: 1, printable: null };
  if (first === 0x09) return { chord: 'Tab', bytes: 1, printable: null };
  if (first === 0x7f || first === 0x08) return { chord: 'Backspace', bytes: 1, printable: null };
  if (first === 0x20) return { chord: 'Space', bytes: 1, printable: ' ' };
  if (first < 0x20) {
    const letter = String.fromCharCode(first + 0x40);
    return { chord: `Ctrl+${letter}`, bytes: 1, printable: null };
  }

  const character = String.fromCodePoint(input.codePointAt(0) ?? first);
  return { chord: character, bytes: character.length, printable: character };
}

/** Decode a whole chunk. Used for pastes and for the input-latency harness. */
export function decodeAll(input: string): readonly DecodedKey[] {
  const keys: DecodedKey[] = [];
  let rest = input;
  while (rest.length > 0) {
    const key = decodeKey(rest);
    if (key === null || key.bytes <= 0) break;
    keys.push(key);
    rest = rest.slice(key.bytes);
  }
  return Object.freeze(keys);
}
