import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const source = readFileSync(new URL('../src/futbol/main.js', import.meta.url), 'utf8');
const settings = source.slice(source.indexOf('const cfg = {'), source.indexOf('const seatsDef ='));
for (const [storedMatch, preference, expected] of [[true,'0',false], [false,'1',true], [false,null,false], [undefined,null,true]]) {
  const values = new Map([['langirt-futbol5', JSON.stringify(storedMatch === undefined ? {} : {autoKick:storedMatch})], ['nidu-autokick',preference]]);
  const context = { localStorage: {getItem:(k) => values.get(k) ?? null} };
  vm.createContext(context);
  const actual = vm.runInContext(settings + '\ncfg.autoKick', context);
  assert.equal(actual, expected);
}
console.log('4 açılış senaryosu geçti: vuruş tercihi eski maç kaydına rağmen korunuyor.');
