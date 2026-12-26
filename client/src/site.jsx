import { useState } from 'react';

export const Logo = () => <a className="logo" href="#">Krikbuzz<span>Live</span></a>;
const FEATURES = [['Live scores', 'Follow every run and wicket of a simulated T20.'], ['Ball by ball', 'Updates arrive the moment each delivery is bowled.'],
  ['AI commentary', 'A line for every ball, with automatic backup.'], ['Predictions', 'Call the next over and climb the leaderboard.'],
  ['Ask Match', 'Type or speak a question about the game.'], ['Wicket alerts', 'Opt in to a notification when a wicket falls.']];

export function Landing() {
  return <div className="site"><header className="bar"><Logo /><nav><a href="#login">Log in</a><a className="btn" href="#signup">Sign up</a></nav></header>
    <section className="stadium"><i className="lamp l" /><i className="lamp r" />
      <h1>Every Ball. Every Moment. Live.</h1><p>A live match centre for a simulated T20, with commentary, predictions and fan chat.</p>
      <a className="btn" href="#signup">Create free account</a> <a className="btn ghost" href="#login">Log in</a></section>
    <div className="features">{FEATURES.map(([t, d]) => <article key={t}><h3>{t}</h3><p>{d}</p></article>)}</div>
    <footer>Krikbuzz Live. All match data is simulated.</footer></div>;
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
  return <div className="auth"><aside><Logo /><h2>Every Ball. Every Moment. Live.</h2><p>Your seat for the next over.</p></aside>
    <form onSubmit={submit} key={mode}><h1>{signup ? 'Create your account' : 'Welcome back'}</h1>
      {signup && field('Full name', 'name', { autoComplete: 'name', maxLength: 40 })}
      {field('Email address', 'email', { type: 'email', autoComplete: 'email' })}
      {field('Password', 'password', { ...secret, autoComplete: signup ? 'new-password' : 'current-password' })}
      {signup && field('Confirm password', 'confirm', { ...secret, autoComplete: 'new-password' })}
      <button type="button" className="link" aria-pressed={show} onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'} password</button>
      {error && <p className="error" role="alert">{error}</p>}
      <button disabled={busy}>{busy ? 'Please wait…' : signup ? 'Sign up' : 'Log in'}</button>
      <p>{signup ? <>Have an account? <a href="#login">Log in</a></> : <>New here? <a href="#signup">Sign up</a></>}</p></form></div>;
}
