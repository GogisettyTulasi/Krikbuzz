import { useState } from 'react';

export const Logo = () => <a className="logo" href="#">Krikbuzz<span>LIVE</span></a>;

const FEATURES = [
  ['01', 'Live match centre', 'Follow the score, run rate, target and every turning point as the match unfolds.'],
  ['02', 'Ball-by-ball feed', 'A clean delivery timeline keeps every run, boundary and wicket in view.'],
  ['03', 'AI match commentary', 'Get a fresh explanation of the action, with automatic commentary as backup.'],
  ['04', 'Predict the next over', 'Make your call, collect points and climb the match leaderboard.'],
  ['05', 'Ask the match', 'Ask questions about the game by typing or using your voice.'],
  ['06', 'Fan zone & alerts', 'Chat with other fans and opt in to wicket notifications.']
];

export function Landing() {
  return (
    <div className="site landing">
      <header className="bar">
        <Logo />
        <nav><a href="#login">Log in</a><a className="btn" href="#signup">Join the match <span>↗</span></a></nav>
      </header>

      <section className="stadium">
        <div className="stadium-grid" />
        <i className="lamp l" /><i className="lamp r" />
        <div className="hero-copy">
          <span className="eyebrow"><i /> THE GAME IS ON</span>
          <h1>Cricket is better<br /><em>when it's live.</em></h1>
          <p>Every ball. Every boundary. Every big moment.<br />Your all-in-one home for the Krikbuzz simulated T20.</p>
          <div className="hero-actions">
            <a className="btn" href="#signup">Enter the stadium <span>→</span></a>
            <a className="text-link" href="#features">Explore the experience <span>↓</span></a>
          </div>
        </div>
        <div className="hero-score">
          <div className="score-top"><span className="live-dot">● LIVE SIMULATION</span><span>T20 · MATCH CENTRE</span></div>
          <div className="score-teams"><div><b className="team-mark">K</b><span>KRikbuzz XI<small>HOME</small></span></div><strong>vs</strong><div><b className="team-mark away">R</b><span>Rival XI<small>AWAY</small></span></div></div>
          <div className="score-bottom"><span><b>Ready?</b><small>First ball is just a click away</small></span><span className="score-arrow">↗</span></div>
        </div>
        <div className="hero-orb orb-one" /><div className="hero-orb orb-two" />
      </section>

      <section className="ticker"><span>THE KRiKBUZZ EXPERIENCE</span><b>LIVE SCORES</b><i>✦</i><b>AI COMMENTARY</b><i>✦</i><b>FAN PREDICTIONS</b><i>✦</i><b>EVERY BALL COUNTS</b></section>

      <section className="intro-block" id="features">
        <div><span className="eyebrow">MORE THAN A SCOREBOARD</span><h2>The whole match.<br /><em>One experience.</em></h2></div>
        <p>From the first delivery to the final result, Krikbuzz brings the match, the insight and the fans together in one place.</p>
      </section>

      <div className="feature-grid">
        {FEATURES.map(([n, title, desc]) => <article className="feature-card" key={n}><span className="feature-number">{n}</span><div className="feature-icon">{['◉','↗','✧','◎','⌕','◌'][Number(n)-1]}</div><h3>{title}</h3><p>{desc}</p><span className="feature-line" /></article>)}
      </div>

      <section className="closing-cta"><div><span className="eyebrow">YOUR SEAT IS WAITING</span><h2>Don't just follow<br />the game. <em>Feel it.</em></h2></div><a className="btn" href="#signup">Create your account <span>→</span></a></section>
      <footer><Logo /><span>All match data is simulated. Built for fans who love every ball.</span><a href="#login">Log in</a></footer>
    </div>
  );
}

export function AuthPage({ mode, api, onSuccess }) {
  const [show, setShow] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const signup = mode === 'signup';
  async function submit(e) {
    e.preventDefault();
    const v = Object.fromEntries(new FormData(e.target));
    if (signup && v.password !== v.confirm) return setError('Passwords do not match');
    setBusy(true); setError('');
    try { onSuccess(await api('/auth/' + mode, v)); }
    catch (err) { setError(err.message); setBusy(false); }
  }
  const field = (label, name, props) => <label>{label}<input name={name} required {...props} /></label>;
  const secret = { type: show ? 'text' : 'password', minLength: signup ? 8 : undefined, maxLength: 72 };
  return <div className="auth auth-redesign">
    <aside className="auth-art">
      <Logo />
      <div className="auth-message"><span className="eyebrow"><i /> YOUR MATCH. YOUR MOMENT.</span><h1>Stay close<br />to <em>the game.</em></h1><p>Live scores, sharp insights and every moment that makes cricket unforgettable.</p></div>
      <div className="auth-mini-score"><span className="live-dot">● MATCH CENTRE</span><b>EVERY BALL<br />HAS A STORY.</b><small>KRIKBUZZ LIVE</small></div>
      <small className="auth-footnote">A fan experience for the love of the game.</small>
    </aside>
    <main className="auth-main">
      <a className="back-home" href="#">← Back to home</a>
      <form onSubmit={submit} key={mode} className="auth-form">
        <span className="eyebrow">{signup ? 'GET IN THE GAME' : 'GOOD TO HAVE YOU BACK'}</span>
        <h2>{signup ? 'Create your account' : 'Welcome back.'}</h2>
        <p>{signup ? 'Set up your account and take your place in the stands.' : 'Log in to pick up right where the match left off.'}</p>
        {signup && field('Full name', 'name', { autoComplete: 'name', maxLength: 40, placeholder: 'Your name' })}
        {field('Email address', 'email', { type: 'email', autoComplete: 'email', placeholder: 'you@example.com' })}
        {field('Password', 'password', { ...secret, autoComplete: signup ? 'new-password' : 'current-password', placeholder: 'Enter your password' })}
        {signup && field('Confirm password', 'confirm', { ...secret, autoComplete: 'new-password', placeholder: 'Enter password again' })}
        <button type="button" className="link password-toggle" aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Hide password' : 'Show password'}</button>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="auth-submit" disabled={busy}>{busy ? 'Please wait…' : signup ? 'Create account →' : 'Log in →'}</button>
        <p className="auth-switch">{signup ? <>Already have an account? <a href="#login">Log in</a></> : <>New to Krikbuzz? <a href="#signup">Create an account</a></>}</p>
      </form>
    </main>
  </div>;
}
