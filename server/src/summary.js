import { grounded } from './llm.js';
export function highlights(s) {
  const bat = Object.entries(s.batting).sort((a, b) => b[1].runs - a[1].runs || a[1].balls - b[1].balls)[0];
  const bowl = Object.entries(s.bowling).sort((a, b) => b[1].wickets - a[1].wickets || a[1].runs - b[1].runs)[0];
  const overs = s.overs.map((o, i) => ({ ...o, over: i + 1 }));
  const key = overs.sort((a, b) => b.wickets - a.wickets || b.runs - a.runs)[0];
  return [
    `Top batting: ${bat[0]} scored ${bat[1].runs} off ${bat[1].balls} balls.`,
    `Best bowling: ${bowl[0]} took ${bowl[1].wickets} for ${bowl[1].runs}.`,
    `Key over: over ${key.over} brought ${key.runs} runs and ${key.wickets} wickets.`,
  ];
}
export async function summarise(db, s, broadcast) {
  try {
    const lines = await Promise.all(highlights(s).map(h => grounded('Give this innings highlight.', h)));
    await db.inningsSummary.create({ data: { cycle: s.cycle, innings: s.innings, highlights: lines } });
    broadcast({ type: 'summary', matchId: 'demo', innings: s.innings, highlights: lines });
  } catch (e) { if (e.code !== 'P2002') console.error('summary failed', e.message); }
}
