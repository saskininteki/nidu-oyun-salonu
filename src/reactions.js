// Yalnız kısa, bağlama uygun kayıtlar. Kurtarışta konuşma yok.
import lines from './futbol/voice-lines.json';
export const REACTION_LINES = {
  // Oyun/top başı: her seferinde "Let's play!" demesin (go1–go6: Here we go!, Ready? Let's go!, Game on!, Watch this!, I'm ready!, Let's have fun!)
  start: ['start', 'go1', 'go2', 'go3', 'go4', 'go5', 'go6'],
  goal: ['cheer', 'joy2', 'joy7', 'joy8', 'joy10'], // Yay!, Woohoo!, Nice one!, Oh yeah!, Hooray!
  oops: ['oops', 'sad1', 'sad4', 'sad10'], // Oh no!, Oopsie!, Nooo!
  win: ['cheer', 'joy2', 'joy8', 'joy10'],
  lose: ['oops', 'sad1', 'sad10'],
  save: [],
};
const lastLine = new Map();
export const hasReactionLine = (charId, line) => lines[charId]?.includes(line) === true;
export function pickReactionLine(charId, event, random = Math.random) {
  const pool = (REACTION_LINES[event] || [event]).filter((line) => hasReactionLine(charId, line));
  if (!pool.length) return null;
  const key = `${charId}:${event}`;
  const candidates = pool.length > 1 ? pool.filter((line) => line !== lastLine.get(key)) : pool;
  const line = candidates[Math.min(candidates.length - 1, Math.floor(random() * candidates.length))];
  lastLine.set(key, line);
  return line;
}
