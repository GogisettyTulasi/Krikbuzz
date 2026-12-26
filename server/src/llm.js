
const BASE_FILLER = new Set(
  'a an the is are was in of this to so far with and currently has have had their there s'.split(' ')
);

// Remove trailing slashes to avoid double slashes in the API URL.
function getChatCompletionsUrl(baseUrl) {
  return `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
}

// Any OpenAI-compatible endpoint (Groq, OpenRouter, Gemini).
export async function llm(system, user) {
  const { LLM_BASE_URL, LLM_API_KEY, LLM_MODEL } = process.env;

  if (!LLM_BASE_URL || !LLM_API_KEY || !LLM_MODEL) {
    console.warn('LLM configuration is incomplete. Using fallback commentary.');
    return null;
  }

  try {
    const url = getChatCompletionsUrl(LLM_BASE_URL);

    const response = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(15000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${LLM_API_KEY}`
      },
      body: JSON.stringify({
        model: LLM_MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user }
        ],
        temperature: 0.7
      })
    });

    if (!response.ok) {
      const errorBody = await response.text();

      // Do not log API keys or authorization headers.
      console.error(
        `LLM HTTP ${response.status} (${response.statusText}):`,
        errorBody.slice(0, 1500)
      );

      return null;
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content;

    if (typeof content !== 'string' || !content.trim()) {
      console.error('LLM returned an empty or unexpected response.');
      return null;
    }

    return content.trim();

  } catch (error) {
    console.error('LLM request failed:', error.message);
    return null;
  }
}

// Allow-list check: a rewording may use only words from the fact
// plus approved filler words.
export function validRewording(text, fact) {
  const words = value =>
    value.toLowerCase().match(/[a-z]+|\d+(\.\d+)?/g) ?? [];

  const allowed = new Set(words(fact));

  const key = value =>
    words(value)
      .filter(word => !BASE_FILLER.has(word))
      .join(' ');

  return (
    typeof text === 'string' &&
    text.length < 300 &&
    words(text).every(
      word => allowed.has(word) || BASE_FILLER.has(word)
    ) &&
    key(text) === key(fact)
  );
}

/** The backend computes the fact; the model may only reword it. */
export async function grounded(question, fact) {
  const text = await llm(
    'Reword FACT as an answer to QUESTION. Use only words and numbers from FACT, in the same order.',
    JSON.stringify({
      QUESTION: question,
      FACT: fact
    })
  );

  return text && validRewording(text, fact) ? text : fact;
}

export function fallbackLine(m) {
  const {
    bowler,
    batter,
    kind,
    runs,
    wicket,
    score: s
  } = m;

  const event = wicket
    ? `OUT! ${wicket.player} is ${wicket.type}${wicket.type === 'run out' ? '.' : `, ${bowler} strikes.`}`
    : runs === 6
      ? `SIX! ${batter} clears the rope off ${bowler}.`
      : runs === 4
        ? `FOUR! ${batter} finds the boundary off ${bowler}.`
        : kind === 'wd'
          ? `Wide from ${bowler}, one extra.`
          : kind === 'nb'
            ? `No-ball from ${bowler}, one extra.`
            : kind === 'b' || kind === 'lb'
              ? `One ${kind === 'b' ? 'bye' : 'leg bye'} off ${bowler}.`
              : runs
                ? `${batter} takes ${runs} off ${bowler}.`
                : `Dot ball. ${bowler} keeps ${batter} quiet.`;

  const chase =
    s.target && s.status === 'live'
      ? ` ${s.target - s.runs} needed from ${120 - s.legalBalls}.`
      : '';

  return `${event} ${s.battingTeam} ${s.runs}/${s.wickets}.${chase}`;
}

let active = 0;

export async function commentate(db, m, broadcast) {
  const {
    seq,
    over,
    ball,
    batter,
    bowler,
    kind,
    runs,
    extras,
    wicket,
    score: s
  } = m;

  let text = null;
  let source = 'fallback';

  if (active < 3 && process.env.LLM_API_KEY) {
    active++;

    try {
      const facts = JSON.stringify({
        over,
        ball,
        batter,
        bowler,
        kind,
        runs,
        extras,
        wicket,
        team: s.battingTeam,
        total: s.runs,
        wickets: s.wickets,
        target: s.target
      });

      for (let i = 0; i < 2 && !text; i++) {
        text = await llm(
          'Write one short cricket commentary line. Use only the facts in this JSON. Invent no shots, fielders or statistics.',
          facts
        );
      }

      if (text) {
        source = 'ai';
      }
    } finally {
      active--;
    }
  }

  try {
    text ??= fallbackLine(m);

    await db.aICommentary.create({
      data: {
        seq,
        text,
        source
      }
    });

    await broadcast({
      type: 'commentary',
      matchId: 'demo',
      ballSeq: seq,
      text,
      source
    });

  } catch (error) {
    console.error(
      'Commentary failed:',
      seq,
      error.message
    );
  }
}
