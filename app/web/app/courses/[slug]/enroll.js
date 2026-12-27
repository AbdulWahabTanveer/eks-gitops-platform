'use client';
import { useState } from 'react';

// Posts to /api on the same host; the Ingress routes /api to the API Service.
export default function Enroll({ slug }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState({ status: 'idle', message: '' });

  async function submit(e) {
    e.preventDefault();
    setState({ status: 'busy', message: '' });
    try {
      const res = await fetch(`/api/courses/${slug}/enrollments`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }),
      });
      const body = await res.json();
      setState(res.ok ? { status: 'done', message: res.status === 201 ? 'You are enrolled.' : 'You were already enrolled.' } : { status: 'error', message: body.error });
    } catch {
      setState({ status: 'error', message: 'Could not reach the API.' });
    }
  }

  return (
    <form className="enroll" onSubmit={submit}>
      <label htmlFor="email">Enrol with your email (this is a demo, so a made-up one is fine)</label>
      <div>
        <input id="email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
        <button disabled={state.status === 'busy'}>Enrol</button>
      </div>
      {state.message && <p className={state.status === 'error' ? 'error' : 'ok'}>{state.message}</p>}
    </form>
  );
}
