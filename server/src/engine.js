const squad = s => s.split(',');
export const TEAMS = [
  { name: 'Lavender Lions', players: squad('Arjun Rao,Kabir Sen,Neil Dsouza,Ravi Teja,Sam Ali,Vivek Nair,Om Jain,Harsh Gill,Irfan Shah,Dev Patel,Yash Roy') },
  { name: 'Violet Vipers', players: squad('Aman Das,Rohan Iyer,Farhan Khan,Joel Mathew,Kiran Bose,Manav Sethi,Nikhil Varma,Tarun Lal,Zaid Mir,Pranav Kulkarni,Uday Reddy') },
];
const WEIGHTS = { 0: 32, 1: 34, 2: 8, 3: 1, 4: 11, 6: 5, W: 4.5, wd: 3, nb: 1, b: 1, lb: 1.5 };
function pick(rng) {
  let x = rng() * Object.values(WEIGHTS).reduce((a, b) => a + b);
  for (const [k, w] of Object.entries(WEIGHTS)) if ((x -= w) < 0) return k;
  return '0';
}
const innings = (cycle, n, target = null) => ({
  cycle, innings: n, target, legal: 0, runs: 0, wickets: 0, extras: 0,
  striker: 0, nonStriker: 1, nextBat: 2, bowler: 6, batting: {}, bowling: {}, status: 'live',
});

/** Pure: takes the last state, returns the next state and the ball that produced it. */
export function step(prev, rng = Math.random) {
  let s;
  if (!prev) s = innings(1, 1);
  else if (prev.status === 'innings_break') s = innings(prev.cycle, 2, prev.runs + 1);
  else if (prev.status === 'complete') s = innings(prev.cycle + 1, 1);
  else s = structuredClone(prev);

  const batTeam = TEAMS[s.innings - 1], bowlTeam = TEAMS[2 - s.innings];
  const batter = batTeam.players[s.striker], bowler = bowlTeam.players[s.bowler];
  const kind = pick(rng);
  const legal = kind !== 'wd' && kind !== 'nb';
  const runs = /^\d$/.test(kind) ? Number(kind) : 0;
  const extras = ['wd', 'nb', 'b', 'lb'].includes(kind) ? 1 : 0;
  let wicket = null;
  if (kind === 'W') {
    const type = ['bowled', 'caught', 'lbw', 'stumped', 'run out'][Math.floor(rng() * 5)];
    const out = type === 'run out' && rng() < 0.5 ? s.nonStriker : s.striker;
    const fielder = type === 'stumped' ? bowlTeam.players[4] // wicketkeeper
      : type === 'caught' || type === 'run out' ? bowlTeam.players[(s.bowler + 1 + Math.floor(rng() * 10)) % 11] : null;
    wicket = { player: batTeam.players[out], type, fielder, index: out };
  }
  const over = Math.floor(s.legal / 6) + 1, ball = (s.legal % 6) + 1;

  if (s.startedOver !== over) { s.startedOver = over; s.overStartRuns = s.runs; }
  const overStats = ((s.overs ??= [])[over - 1] ??= { runs: 0, wickets: 0 });
  overStats.runs += runs + extras;
  if (wicket) overStats.wickets++;
  const bat = (s.batting[batter] ??= { runs: 0, balls: 0, fours: 0, sixes: 0, out: false, pos: s.striker });
  const bowl = (s.bowling[bowler] ??= { balls: 0, runs: 0, wickets: 0, maidens: 0, pos: s.bowler });
  if (kind !== 'wd') bat.balls++;
  bat.runs += runs;
  if (runs === 4) bat.fours++;
  if (runs === 6) bat.sixes++;
  if (legal) { s.legal++; bowl.balls++; }
  bowl.runs += runs + (kind === 'wd' || kind === 'nb' ? extras : 0); // byes are not the bowler's
  overStats.conceded = (overStats.conceded ?? 0) + runs + (kind === 'wd' || kind === 'nb' ? extras : 0);
  s.runs += runs + extras;
  s.extras += extras;

  if ((runs + (kind === 'b' || kind === 'lb' ? extras : 0)) % 2) [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
  const stand = (s.partnership ??= { runs: 0, balls: 0 });
  stand.runs += runs + extras;
  if (legal) stand.balls++;
  if (wicket) {
    const gone = (s.batting[wicket.player] ??= { runs: 0, balls: 0, fours: 0, sixes: 0, out: false, pos: wicket.index });
    gone.out = true;
    gone.how = wicket.type === 'run out' ? `run out (${wicket.fielder})` : wicket.type === 'caught' ? `c ${wicket.fielder} b ${bowler}`
      : wicket.type === 'stumped' ? `st ${wicket.fielder} b ${bowler}` : `${wicket.type === 'lbw' ? 'lbw ' : ''}b ${bowler}`;
    if (wicket.type !== 'run out') bowl.wickets++;
    s.wickets++;
    (s.fow ??= []).push({ wicket: s.wickets, player: wicket.player, runs: s.runs, over: `${Math.floor(s.legal / 6)}.${s.legal % 6}`, partnership: stand.runs });
    s.partnership = { runs: 0, balls: 0 };
    if (s.wickets < 10) s[wicket.index === s.striker ? 'striker' : 'nonStriker'] = s.nextBat++;
  }
  if (legal && s.legal % 6 === 0) {
    if (!overStats.conceded) bowl.maidens++;
    [s.striker, s.nonStriker] = [s.nonStriker, s.striker];
    s.bowler = 6 + ((s.legal / 6) % 5);
  }
  const chased = s.innings === 2 && s.runs >= s.target;
  if (chased || s.wickets === 10 || s.legal === 120) s.status = s.innings === 1 ? 'innings_break' : 'complete';

  return {
    state: s,
    ball: { innings: s.innings, over, ball, kind, batter, bowler, runs, extras, wicket },
  };
}

export function result(s) {
  if (s.status !== 'complete') return null;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (s.runs >= s.target) return `${TEAMS[1].name} won by ${plural(10 - s.wickets, 'wicket')}`;
  if (s.runs === s.target - 1) return 'Match tied';
  return `${TEAMS[0].name} won by ${plural(s.target - 1 - s.runs, 'run')}`;
}
export function score(s) {
  return {
    status: s.status, innings: s.innings, battingTeam: TEAMS[s.innings - 1].name, result: result(s),
    partnership: s.partnership ?? { runs: 0, balls: 0 }, fallOfWickets: s.fow ?? [], bowlingTeam: TEAMS[2 - s.innings].name,
    runs: s.runs, wickets: s.wickets, extras: s.extras, legalBalls: s.legal,
    overs: `${Math.floor(s.legal / 6)}.${s.legal % 6}`,
    runRate: s.legal ? +(s.runs * 6 / s.legal).toFixed(2) : 0,
    target: s.target,
    requiredRunRate: s.target && s.legal < 120 ? +(Math.max(0, s.target - s.runs) * 6 / (120 - s.legal)).toFixed(2) : null,
    striker: TEAMS[s.innings - 1].players[s.striker],
    nonStriker: TEAMS[s.innings - 1].players[s.nonStriker],
    batting: s.batting, bowling: s.bowling,
  };
}
