import { TEAMS } from './engine.js';
export const BUCKETS = ['0-5', '6-10', '11+'];
export const bucketOf = runs => BUCKETS[runs <= 5 ? 0 : runs <= 10 ? 1 : 2];
export const points = (pick, actual) => [10, 3, 0][Math.abs(BUCKETS.indexOf(pick) - BUCKETS.indexOf(actual))];
/** Which cycle a prediction belongs to, or null if that over has already started. */
export function openCycle(state, innings, over) {
  if (!state || state.status === 'complete') return (state?.cycle ?? 0) + 1;
  if (state.status === 'innings_break') return innings === 2 ? state.cycle : null;
  const open = innings > state.innings || (innings === state.innings && over > state.startedOver);
  return open ? state.cycle : null;
}
export function answer(question, s) {
  if (!s) return 'No match data is available yet.';
  const q = question.toLowerCase();
  const top = (table, key) => Object.entries(table).sort((a, b) => b[1][key] - a[1][key])[0];
  if (/top scorer|most runs/.test(q)) {
    const [n, p] = top(s.batting, 'runs');
    return `In this innings, ${n} has the most runs: ${p.runs} off ${p.balls} balls.`;
  }
  if (/most wickets/.test(q)) {
    const [n, p] = top(s.bowling, 'wickets');
    return p.wickets ? `In this innings, ${n} has the most wickets: ${p.wickets}.` : 'No wickets for any bowler in this innings yet.';
  }
  if (/required|runs.*(need|to win)/.test(q))
    return s.target ? `${Math.max(0, s.target - s.runs)} runs needed from ${120 - s.legal} balls.` : 'There is no target in the first innings.';
  if (/partnership/.test(q)) return `The current partnership is ${s.partnership?.runs ?? 0} runs from ${s.partnership?.balls ?? 0} balls.`;
  if (/who.*batting/.test(q)) { const t = TEAMS[s.innings - 1]; return `${t.name} are batting: ${t.players[s.striker]} on strike with ${t.players[s.nonStriker]}.`; }
  if (/bowler|who.*bowling/.test(q)) return `The bowler for the current or next over is ${TEAMS[2 - s.innings].players[s.bowler]}.`;
  if (/how many wickets|wickets (have )?f[ae]ll/.test(q)) return `${s.wickets} wickets have fallen in this innings.`;
  if (/\bscore\b/.test(q)) return `${TEAMS[s.innings - 1].name} are ${s.runs} for ${s.wickets} after ${Math.floor(s.legal / 6)}.${s.legal % 6} overs.`;
  if (/run rate/.test(q)) return `The current run rate is ${(s.legal ? s.runs * 6 / s.legal : 0).toFixed(2)}.`;
  if (/balls (remain|left)/.test(q)) return `${120 - s.legal} legal balls remain in this innings.`;
  return 'I cannot answer that from the match data yet. Try asking about the top scorer, wickets, run rate, runs required or balls remaining.';
}
