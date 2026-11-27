import { readFileSync, existsSync } from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';

const lines = JSON.parse(readFileSync(new URL('../src/futbol/voice-lines.json', import.meta.url)));
const source = readFileSync(new URL('../src/reactions.js', import.meta.url), 'utf8')
  .replace(/^import .*;$/m, '').replaceAll('export ', '');
const context = vm.createContext({ lines });
const { pickReactionLine, REACTION_LINES } = vm.runInContext(source + '\n({pickReactionLine,REACTION_LINES})', context);
for (const char of Object.keys(lines)) {
  assert.equal(pickReactionLine(char, 'save'), null, `${char}: kurtarış sessiz`);
  for (const event of ['goal', 'oops', 'win', 'lose']) {
    let previous;
    const count = REACTION_LINES[event].filter(line => lines[char].includes(line)).length;
    for (let i = 0; i < 12; i++) {
      const line = pickReactionLine(char, event, () => 0);
      assert.ok(line, `${char}/${event}: kayıt bulunmalı`);
      assert.ok(existsSync(new URL(`../public/voices/${char}/en-${line}.wav`, import.meta.url)), `${char}/${line}: ses dosyası var`);
      if (count > 1) assert.notEqual(line, previous, `${char}/${event}: peş peşe aynı kayıt yok`);
      previous = line;
    }
  }
}
assert.equal(pickReactionLine('missing', 'goal'), null);
console.log('4 karakter: kurtarış sessiz, kısa tepkilerin dosyaları mevcut, mevcut çeşitler tekrarsız seçiliyor.');
