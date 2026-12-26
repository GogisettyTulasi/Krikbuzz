
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { Landing, AuthPage, Logo } from './site.jsx';

const saved = () => {
  try {
    return JSON.parse(localStorage.getItem('session'));
  } catch {
    return null;
  }
};

async function api(path, body) {
  const token = saved()?.token;

  const r = await fetch('/api' + path, {
    method: body ? 'POST' : 'GET',
    body: body && JSON.stringify(body),
    headers: {
      'content-type': 'application/json',
      ...(token && { authorization: `Bearer ${token}` })
    }
  });

  const data = await r.json().catch(() => ({}));

  if (r.status === 401 && token) dispatchEvent(new Event('session-expired'));
  if (!r.ok) throw new Error(data.error || 'Request failed. Try again.');

  return data;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding)
    .replace(/-/g, '+')
    .replace(/_/g, '/');

  const rawData = atob(base64);

  return Uint8Array.from(
    [...rawData].map(char => char.charCodeAt(0))
  );
}

const addUnique = (list, item) =>
  list.some(x => x.id === item.id)
    ? list
    : [...list, item].slice(-50);

function useMatch() {
  const [balls, setBalls] = useState([]);
  const [chat, setChat] = useState([]);
  const [lines, setLines] = useState({});
  const [online, setOnline] = useState(false);

  useEffect(() => {
    let ws, timer, last = null, stopped = false;

    const retry = () => {
      if (!stopped) timer = setTimeout(connect, 2000);
    };

    async function connect() {
      try {
        if (last === null)
          last = Math.max(0, (await api('/matches')).matches[0].seq - 30);
      } catch {
        return retry();
      }

      if (stopped) return;

      ws = new WebSocket(
        `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=demo&since=${last}`
      );

      ws.onopen = () => {
        setOnline(true);

        api('/matches/demo/commentary')
          .then(d => setLines(l => ({
            ...Object.fromEntries(d.commentary.map(x => [x.seq, x])),
            ...l
          })))
          .catch(() => {});

        api('/matches/demo/chat')
          .then(d => setChat(c => d.messages.reduce(addUnique, c)))
          .catch(() => {});
      };

      ws.onmessage = e => {
        const m = JSON.parse(e.data);

        if (m.type === 'chat')
          setChat(c => addUnique(c, m.message));

        if (m.type === 'commentary')
          setLines(l => ({ ...l, [m.ballSeq]: m }));

        if (m.type === 'ball' && m.seq > last) {
          last = m.seq;
          setBalls(b => [m, ...b].slice(0, 60));
        }
      };

      ws.onclose = () => {
        setOnline(false);
        retry();
      };
    }

    connect();

    return () => {
      stopped = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, []);

  return { balls, chat, setChat, lines, online };
}

function Form({ fields, button, onSubmit }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();

    const form = e.target;

    setBusy(true);
    setNote('');

    try {
      setNote(await onSubmit(Object.fromEntries(new FormData(form))) || '');
      form.reset();
    } catch (err) {
      setNote(err.message);
    }

    setBusy(false);
  }

  return (
    <form onSubmit={submit}>
      {fields}
      <button disabled={busy}>{button}</button>
      <p role="status">{note}</p>
    </form>
  );
}

const Input = ({ label, ...p }) => (
  <label>{label}<input required {...p} /></label>
);

const Table = ({ head, rows }) => (
  <table>
    <thead>
      <tr>{head.map(h => <th key={h}>{h}</th>)}</tr>
    </thead>
    <tbody>
      {rows.map((r, i) => (
        <tr key={i}>
          {r.map((c, j) => <td key={j}>{c}</td>)}
        </tr>
      ))}
    </tbody>
  </table>
);

const lastBall = () => {
  try {
    return JSON.parse(localStorage.getItem('lastBall'));
  } catch {
    return null;
  }
};

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
}

function Dashboard({ session, logout }) {
  const [cached] = useState(lastBall);
  const { balls, chat, setChat, lines, online } = useMatch();

  const [page, setPage] = useState(location.hash.slice(1) || 'home');
  const [board, setBoard] = useState([]);
  const [pushStatus, setPushStatus] = useState('');

  async function enableNotifications() {
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
        throw new Error('Push notifications are not supported by this browser.');
      }

      if (!session) {
        throw new Error('Please log in first.');
      }

      const permission = await Notification.requestPermission();

      if (permission !== 'granted') {
        throw new Error('Notification permission was not granted.');
      }

      const registration = await navigator.serviceWorker.ready;
      const { publicKey } = await api('/push/public-key');

      if (!publicKey) {
        throw new Error('VAPID public key is missing.');
      }

      let subscription = await registration.pushManager.getSubscription();

      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey)
        });
      }

      await api('/push/subscribe', {
        subscription: subscription.toJSON()
      });

      setPushStatus('Notifications enabled successfully!');
    } catch (err) {
      setPushStatus(err.message);
    }
  }

  useEffect(() => {
    const f = () => setPage(location.hash.slice(1) || 'home');

    addEventListener('hashchange', f);

    return () => removeEventListener('hashchange', f);
  }, []);

  const top = balls[0] ?? cached;
  const s = top?.score;

  useEffect(() => {
    try {
      if (balls[0])
        localStorage.setItem('lastBall', JSON.stringify(balls[0]));
    } catch {}
  }, [balls]);

  const overKey = s && `${s.innings}.${top.over}`;

  useEffect(() => {
    api('/matches/demo/leaderboard')
      .then(d => setBoard(d.leaderboard))
      .catch(() => {});
  }, [page, overKey]);

  const next = !s || s.status === 'complete'
    ? { innings: 1, over: 1 }
    : s.status === 'innings_break'
      ? { innings: 2, over: 1 }
      : { innings: s.innings, over: top.over + 1 };

  const [sums, setSums] = useState([]);

  useEffect(() => {
    api('/matches/demo/summaries')
      .then(d => setSums(d.summaries))
      .catch(() => {});
  }, [page, overKey]);

  const [mine, setMine] = useState([]);
  const [heard, setHeard] = useState('');

  useEffect(() => {
    if (session && page === 'predict') {
      api('/matches/demo/predictions')
        .then(d => setMine(d.predictions))
        .catch(() => {});
    }
  }, [page, overKey, session]);

  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;

  function speak() {
    const r = new Speech();

    r.lang = 'en-IN';
    setHeard('Listening…');

    r.onerror = () =>
      setHeard('Could not hear that. Type your question instead.');

    r.onresult = async e => {
      const question = e.results[0][0].transcript;

      try {
        const { answer } = await api('/matches/demo/ask', { question });

        setHeard(`${question}: ${answer}`);

        window.speechSynthesis?.speak(
          new SpeechSynthesisUtterance(answer)
        );
      } catch (err) {
        setHeard(err.message);
      }
    };

    r.start();
  }

  const signedOut = <p><a href="#login">Log in</a> to take part.</p>;

  const badge = name => (
    <i className="badge">
      {name?.split(' ').map(w => w[0]).join('')}
    </i>
  );

  const mark = b => b.wicket ? 'W' : b.extras ? b.kind : b.runs;

  const chip = b => (
    <i
      key={b.seq}
      className={`chip ${b.wicket ? 'w' : b.runs >= 4 ? 'four' : ''}`}
    >
      {mark(b)}
    </i>
  );

  const thisOver = balls
    .filter(b => b.innings === top?.innings && b.over === top?.over)
    .reverse();

  const score = !s
    ? <section className="empty">Waiting for the first delivery…</section>
    : (
      <section className="hero">
        <p>
          <span className="pill live">{online ? 'LIVE' : 'OFFLINE'}</span>
          <span className="pill">SIMULATED T20</span>
          <span className="pill">Innings {s.innings}: {s.status.replace('_', ' ')}</span>
        </p>

        {!online && (
          <p role="status">
            <b>Not connected. This is the last saved score and may be out of date.</b>
          </p>
        )}

        {s.result && <p className="result" role="status">{s.result}</p>}

        <div className="teams">
          {badge(s.battingTeam)}
          <div>
            <h2>{s.battingTeam}</h2>
            <small>v {s.bowlingTeam}</small>
          </div>
        </div>

        <p><strong>{s.runs}/{s.wickets}</strong> <span>({s.overs} overs)</span></p>

        <dl>
          <div><dt>Run rate</dt><dd>{s.runRate}</dd></div>
          {s.target && <>
            <div><dt>Target</dt><dd>{s.target}</dd></div>
            <div><dt>Required rate</dt><dd>{s.requiredRunRate ?? '-'}</dd></div>
          </>}
          {s.partnership && (
            <div><dt>Partnership</dt><dd>{s.partnership.runs} ({s.partnership.balls})</dd></div>
          )}
          {top.bowler && <div><dt>Bowler</dt><dd>{top.bowler} {s.bowling[top.bowler] ? `${s.bowling[top.bowler].wickets}/${s.bowling[top.bowler].runs}` : ''}</dd></div>}<div><dt>On strike</dt><dd>{s.striker}</dd></div>
          <div><dt>Non-striker</dt><dd>{s.nonStriker}</dd></div>
        </dl>

        {thisOver.length > 0 && (
          <div className="over">
            <span>This over</span>
            {thisOver.map(chip)}
          </div>
        )}
      </section>
    );

  const feed = (
    <section className="page-panel live-feed-panel">
      <div className="panel-heading"><div><span className="eyebrow">BALL BY BALL</span><h2>Live commentary</h2><p>Every delivery, every turning point — as it happens.</p></div><span className="chat-online"><i/> {online ? 'Live feed' : 'Reconnecting'}</span></div>
      {!balls.length && <p>No deliveries received yet.</p>}

      <ol className="timeline">
        {balls.map(b => (
          <li
            key={b.seq}
            className={b.wicket ? 'wicket' : b.runs >= 4 ? 'boundary' : ''}
          >
            {chip(b)}
            <div>
              <b>{b.over - 1}.{b.ball}</b> {b.bowler} to {b.batter}
              <p>{lines[b.seq]?.text ?? 'Commentary on the way…'}</p>
              {lines[b.seq] && (
                <small>
                  {lines[b.seq].source === 'ai' ? 'AI commentary' : 'Auto commentary'}
                </small>
              )}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );

  const leaders = (
    <section className="page-panel leaderboard-page">
      <div className="panel-heading"><div><span className="eyebrow">THE FAN STANDINGS</span><h2>Leaderboard</h2><p>Big cricket knowledge deserves a place on the board.</p></div><span className="panel-icon">♛</span></div>
      {board.length
        ? (
          <Table
            head={['#', 'Fan', 'Points', 'Accuracy']}
            rows={board.map(r => [
              r.rank,
              r.userId === session?.user.id ? `${r.name} (you)` : r.name,
              r.points,
              r.accuracy + '%'
            ])}
          />
        )
        : <p>No scored predictions in this match yet.</p>}
    </section>
  );

  const [history, setHistory] = useState(null);
  useEffect(() => { if (page === 'history') api('/matches/history').then(d => setHistory(d.matches)).catch(() => setHistory([])); }, [page]);
  useEffect(() => {
    if (typeof Notification === 'undefined') return setPushStatus('This browser does not support notifications.');
    if (Notification.permission === 'denied') return setPushStatus('Blocked. Allow notifications in your browser settings.');
    navigator.serviceWorker?.getRegistration().then(r => r?.pushManager?.getSubscription())
      .then(sub => setPushStatus(sub ? 'Notifications are on for this browser.' : 'Notifications are off.')).catch(() => {});
  }, []);
  const notify = <section><h2>Wicket notifications</h2><p role="status">{pushStatus}</p><button onClick={enableNotifications}>Enable wicket notifications</button></section>;

  const pages = {
    home: <>
      <h2>Hello, {session.user.name}</h2>
      {score}
      <div className="cards"><a href="#live">Live commentary</a><a href="#predict">Predict next over</a><a href="#ask">Ask Match</a><a href="#scorecard">Full scorecard</a></div>
      {leaders}{notify}
    </>,

    live: <>{score}{feed}</>,

    scorecard: !s
      ? score
      : <>
        {score}
        {sums.map(x => (
          <section className="page-panel innings-highlights" key={x.innings}>
            <div className="panel-heading"><div><span className="eyebrow">MATCH MOMENTS</span><h2>Innings {x.innings} highlights</h2></div><span className="panel-icon">✦</span></div>
            <ul>{x.highlights.map(h => <li key={h}>{h}</li>)}</ul>
          </section>
        ))}

        <section className="page-panel scorecard-table">
          <div className="panel-heading"><div><span className="eyebrow">THE BATTERS</span><h2>{s.battingTeam} batting</h2><p>Runs, deliveries and scoring rate.</p></div><span className="panel-icon">🏏</span></div>
          <Table
            head={['Player', 'R', 'B', '4s', '6s', 'SR']}
            rows={Object.entries(s.batting)
              .sort((a, b) => a[1].pos - b[1].pos)
              .map(([n, p]) => [
                <>{n}<small>{p.out ? p.how ?? 'out' : 'not out'}</small></>,
                p.runs, p.balls, p.fours, p.sixes,
                p.balls ? (p.runs * 100 / p.balls).toFixed(1) : '-'
              ])}
          />
          <p>Extras {s.extras}</p>
          {s.fallOfWickets?.length > 0 && <>
            <h3>Fall of wickets and partnerships</h3>
            <Table
              head={['Batter', 'Score', 'Over', 'Stand']}
              rows={s.fallOfWickets.map(f => [
                f.player, `${f.runs}/${f.wicket}`, f.over, f.partnership
              ])}
            />
          </>}
        </section>

        <section className="page-panel scorecard-table">
          <div className="panel-heading"><div><span className="eyebrow">THE BOWLERS</span><h2>{s.bowlingTeam} bowling</h2><p>Overs, wickets and economy.</p></div><span className="panel-icon">✧</span></div>
          <Table
            head={['Bowler', 'O', 'M', 'R', 'W', 'Econ']}
            rows={Object.entries(s.bowling)
              .sort((a, b) => a[1].pos - b[1].pos)
              .map(([n, p]) => [
                n,
                `${Math.floor(p.balls / 6)}.${p.balls % 6}`,
                p.maidens ?? 0,
                p.runs,
                p.wickets,
                p.balls ? (p.runs * 6 / p.balls).toFixed(2) : '-'
              ])}
          />
        </section>
      </>,

    history: <section className="page-panel history-page"><div className="panel-heading"><div><span className="eyebrow">YOUR CRICKET JOURNEY</span><h2>Match history</h2><p>Revisit the games and moments you've followed.</p></div><span className="panel-icon">◷</span></div>{!history ? <p>Loading your matches…</p> : !history.length ? <div className="empty-state"><span>🏏</span><h3>Your story starts here</h3><p>Completed matches will appear here after the final ball.</p><a className="btn" href="#live">Explore live match →</a></div>
      : <div className="table-wrap"><Table head={['Match', 'Result', 'First innings', 'Chase']} rows={history.map(m => [`#${m.cycle}`, m.result, m.firstInnings, m.chase])} /></div>}</section>,
    predict: (
      <section className="page-panel prediction-page">
        <div className="panel-heading"><div><span className="eyebrow">MAKE YOUR CALL</span><h2>Predict the next over</h2><p>Trust your cricket instincts. Every prediction counts.</p></div><span className="panel-icon">✦</span></div>
        <div className="prediction-hero"><div><span className="eyebrow">UP NEXT</span><h3>Innings {next.innings} <b>·</b> Over {next.over}</h3><p>How many runs will the batting side score?</p></div><div className="prediction-ball">🏏</div></div>
        {next.over > 20
          ? <p>No more overs this innings.</p>
          : !session
            ? signedOut
            : (
              <Form
                button="Lock in prediction"
                fields={
                  <label>
                    Runs
                    <select name="bucket">
                      <option value="0-5">0–5</option>
                      <option value="6-10">6–10</option>
                      <option value="11+">11+</option>
                    </select>
                  </label>
                }
                onSubmit={async v => {
                  await api('/matches/demo/predictions', {
                    ...next,
                    bucket: v.bucket
                  });
                  return `Saved for over ${next.over}`;
                }}
              />
            )}

        {mine.length > 0 && <>
          <h3>Your recent predictions</h3>
          <Table
            head={['Innings.over', 'Pick', 'Points']}
            rows={mine.map(p => [
              `${p.innings}.${p.over}`,
              p.bucket,
              p.points ?? 'pending'
            ])}
          />
        </>}
      </section>
    ),

    leaders,

    chat: (
      <section className="page-panel chat-page">
        <div className="panel-heading"><div><span className="eyebrow">THE FAN STAND</span><h2>Fan community</h2><p>Share the excitement with everyone watching.</p></div><span className="chat-online"><i/> {online ? 'Connected' : 'Reconnecting'}</span></div>
        <div className="chat-room"><div className="chat-room-head"><span className="chat-room-avatar">✦</span><div><b>Krikbuzz fan zone</b><small>Match discussion · Be kind, keep it fun</small></div><span className="chat-room-live">● LIVE</span></div><div className="chat-messages">
        {chat.length
          ? (
            <ol>
              {chat.map(m => (
                <li key={m.id}>
                  <span>
                    <b>{m.name}</b>
                    <small>{new Date(m.createdAt).toLocaleTimeString()}</small>
                    {m.text}
                  </span>
                </li>
              ))}
            </ol>
          )
          : <div className="empty-state chat-empty"><span>💬</span><h3>Start the conversation</h3><p>Be the first fan to share a match moment.</p></div>}
        </div>
        {session
          ? (
            <Form
              button="Send"
              fields={<Input label="Message" name="text" maxLength="300" placeholder="Share your match thoughts…" />}
              onSubmit={async v => {
                const d = await api('/matches/demo/chat', v);
                setChat(c => addUnique(c, d.message));
              }}
            />
          )
          : signedOut}
        </div>
      </section>
    ),

    ask: (
      <section className="page-panel ask-page">
        <div className="ask-hero"><div className="ask-spark">✧</div><span className="eyebrow">YOUR AI MATCH COMPANION</span><h2>Every question has<br/><em>a cricket answer.</em></h2><p>Ask about scores, players, partnerships and the moments shaping this match.</p><div className="ask-orbit">🏏</div></div>
        <div className="ask-workspace"><div className="panel-heading"><div><span className="eyebrow">ASK KRiKBUZZ</span><h2>What's on your mind?</h2><p>Get insights from the match as it unfolds.</p></div><span className="panel-icon">✧</span></div>
        <div className="suggested-questions"><span>TRY ASKING</span><div><button type="button" onClick={() => document.querySelector('[name="question"]') && (document.querySelector('[name="question"]').value='Who is the top scorer?')}>Top scorer</button><button type="button" onClick={() => document.querySelector('[name="question"]') && (document.querySelector('[name="question"]').value='What is the current run rate?')}>Current run rate</button><button type="button" onClick={() => document.querySelector('[name="question"]') && (document.querySelector('[name="question"]').value='How many wickets have fallen?')}>Wickets fallen</button></div></div>
        <Form
          button="Ask"
          fields={<Input label="Question" name="question" placeholder="Who is the top scorer?" />}
          onSubmit={async v => (await api('/matches/demo/ask', v)).answer}
        />
        {Speech && <div className="voice-assist"><button className="voice-button" onClick={speak}>🎙 &nbsp; Ask by voice</button><p role="status">{heard || 'Prefer speaking? Ask your question aloud.'}</p></div>}
        </div>
      </section>
    ),

    profile: (
      <div className="profile-page">
        <section className="profile-hero"><div className="profile-cover-orb orb-left"/><div className="profile-cover-orb orb-right"/><div className="profile-avatar">{session?.user.name?.slice(0,1)?.toUpperCase()}</div><div className="profile-identity"><span className="eyebrow">YOUR KRiKBUZZ ID</span><h2>{session?.user.name}</h2><p>{session?.user.email}</p><span className="member-chip">✦ &nbsp; Cricket fan</span></div><button className="profile-logout" onClick={logout}>↗ &nbsp; Log out</button></section>
        <div className="profile-stat-grid"><article><span>♛</span><small>LEADERBOARD</small><b>Fan player</b><em>Keep predicting to climb</em></article><article><span>✦</span><small>YOUR COMMUNITY</small><b>Match day member</b><em>Every fan adds to the game</em></article><article><span>◉</span><small>LIVE EXPERIENCE</small><b>{online ? 'Connected' : 'Offline'}</b><em>Match feed status</em></article></div>
        <section className="settings-panel"><div className="panel-heading"><div><span className="eyebrow">PREFERENCES</span><h2>Match day notifications</h2><p>Choose to hear about the moments that matter.</p></div><span className="panel-icon">♢</span></div><div className="notification-setting"><span className="notification-symbol">🔔</span><div><b>Wicket alerts</b><small>Get notified when a wicket falls during the match.</small></div>{notify}</div></section>
      </div>
    ),

    admin: (
      <section className="page-panel admin-page">
        <div className="panel-heading"><div><span className="eyebrow">MATCH OPERATIONS</span><h2>Admin controls</h2><p>Manage the live simulation safely.</p></div><span className="panel-icon">⚙</span></div>
        {session?.user.role === 'admin'
          ? <>
            <p>
              Feed {online ? 'connected' : 'disconnected'}.
              Latest sequence {balls[0]?.seq ?? '-'}.
            </p>
            <Form
              button="Bowl one delivery"
              onSubmit={async () =>
                `Delivery ${(await api('/matches/demo/simulate', {})).ball.seq} created`
              }
            />
          </>
          : <p>Admins only.</p>}
      </section>
    )
  };

  const nav = [['home', 'Dashboard'], ['live', 'Live match'], ['scorecard', 'Scorecard'], ['history', 'Match history'], ['predict', 'Predictions'],
    ['leaders', 'Leaderboard'], ['chat', 'Chat'], ['ask', 'Ask Match'], ['profile', 'Profile'], ...(session.user.role === 'admin' ? [['admin', 'Admin']] : [])];
  const navIcons = {home:'⌂',live:'◉',scorecard:'▤',history:'◷',predict:'✦',leaders:'♛',chat:'◌',ask:'✧',profile:'◎',admin:'⚙'};
  const pageNames = {home:'Overview',live:'Live match centre',scorecard:'Match scorecard',history:'Match history',predict:'Match predictions',leaders:'Fan leaderboard',chat:'Fan community',ask:'Ask the match',profile:'Your profile',admin:'Match controls'};
  return (
    <div className="shell dashboard-shell">
      <aside className="side dashboard-sidebar">
        <Logo />
        <div className="sidebar-label">WORKSPACE</div>
        <nav>{nav.map(([n, label]) => <a key={n} href={'#' + n} aria-current={n === page ? 'page' : undefined}><i>{navIcons[n]}</i><span>{label}</span>{n === 'live' && <b className="nav-live-dot" />}</a>)}</nav>
        <div className="sidebar-bottom"><div className="sidebar-help"><span>✦</span><b>Every ball tells a story.</b><small>Your match, your moment.</small></div><button className="link" onClick={logout}>↗ &nbsp; Log out</button></div>
      </aside>
      <main className="dashboard-main">
        <header className="dashboard-topbar"><div className="breadcrumb">KRIKBUZZ <span>/</span> {pageNames[page] || 'Overview'}</div><div className="topbar-actions"><span className="connection-pill"><i className={online ? 'connected' : ''}/>{online ? 'Live connection' : 'Reconnecting'}</span><span className="avatar-small">{session.user.name?.slice(0,1)?.toUpperCase()}</span><div><b>{session.user.name}</b><small>Cricket fan</small></div></div></header>
        {page === 'home' ? <><div className="dashboard-heading"><div><span className="eyebrow">SATURDAY, MATCH DAY</span><h1>Good to see you, {session.user.name?.split(' ')[0]} <span>✦</span></h1><p>Your cricket world, all in one place.</p></div><a className="dashboard-date" href="#live">◷ &nbsp; View live centre <span>↗</span></a></div><div className="dashboard-stats"><article><span className="stat-icon lavender">◉</span><div><small>MATCH STATUS</small><b>{s ? (online ? 'Live now' : 'In progress') : 'Ready to play'}</b><em>{s ? 'T20 simulation' : 'Waiting for first ball'}</em></div></article><article><span className="stat-icon pink">✦</span><div><small>CURRENT SCORE</small><b>{s ? `${s.runs}/${s.wickets}` : '— / —'}</b><em>{s ? `${s.overs} overs played` : 'Score appears here'}</em></div></article><article><span className="stat-icon blue">↗</span><div><small>RUN RATE</small><b>{s?.runRate ?? '—'}</b><em>Runs per over</em></div></article><article><span className="stat-icon gold">♛</span><div><small>NEXT PREDICTION</small><b>{next.over > 20 ? 'Innings break' : `Over ${next.over}`}</b><em>Make your call</em></div></article></div><div className="dashboard-grid"><div className="dashboard-primary"><div className="section-heading"><div><span className="eyebrow">THE ACTION</span><h2>Featured match</h2></div><a href="#live">Full match centre ↗</a></div>{score}<div className="quick-actions"><a href="#live"><i>◉</i><span><b>Live commentary</b><small>Follow every delivery</small></span><strong>↗</strong></a><a href="#scorecard"><i>▤</i><span><b>Full scorecard</b><small>Batting and bowling stats</small></span><strong>↗</strong></a><a href="#predict"><i>✦</i><span><b>Make a prediction</b><small>Pick the next over</small></span><strong>↗</strong></a></div></div><div className="dashboard-secondary"><section className="moment-card"><div className="moment-art"><span className="moment-orbit orbit-a"/><span className="moment-orbit orbit-b"/><span className="cricket-ball">●</span><span className="moment-caption">THE MOMENT<br/>IS YOURS</span></div><span className="eyebrow">PLAY ALONG</span><h3>Think you know<br/>what happens next?</h3><p>Make your prediction and climb the leaderboard.</p><a className="btn" href="#predict">Predict this over <span>→</span></a></section>{leaders}{notify}</div></div></> : <><div className="dashboard-heading compact"><div><span className="eyebrow">YOUR KRiKBUZZ SPACE</span><h1>{pageNames[page] || 'Overview'}</h1><p>Stay close to every moment of the match.</p></div></div><div className="dashboard-content">{pages[page] ?? pages.home}</div></>}
      </main>
    </div>
  );
}

function App() {
  const [session, setSession] = useState(saved);
  const [hash, setHash] = useState(location.hash.slice(1));
  const logout = () => { localStorage.removeItem('session'); setSession(null); setHash(''); location.hash = ''; };
  useEffect(() => {
    const change = () => setHash(location.hash.slice(1));
    addEventListener('hashchange', change); addEventListener('session-expired', logout);
    if (saved()) api('/me').catch(() => {}); // a 401 signs out; being offline does not
    return () => { removeEventListener('hashchange', change); removeEventListener('session-expired', logout); };
  }, []);
  useEffect(() => {
    if (!session && hash && hash !== 'login' && hash !== 'signup') location.hash = 'login';
    if (session && ['', 'login', 'signup'].includes(hash)) location.hash = 'home';
  }, [session, hash]);
  const signedIn = data => { localStorage.setItem('session', JSON.stringify(data)); setSession(data); location.hash = 'home'; };
  if (session) return <Dashboard session={session} logout={logout} />;
  return hash === 'login' || hash === 'signup' ? <AuthPage mode={hash} api={api} onSuccess={signedIn} /> : <Landing />;
}

createRoot(document.getElementById('root')).render(<App />);
