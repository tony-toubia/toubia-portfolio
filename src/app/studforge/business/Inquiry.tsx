'use client';

import { useState, type FormEvent } from 'react';
import { choices } from './choices';
import styles from '../site.module.css';

const questions = [
  ['audience', 'What is it for?'],
  ['quantity', 'How many?'],
  ['budget', 'Budget'],
] as const;

export default function Inquiry() {
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const [mail, setMail] = useState('');
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    setState('sending');
    setError('');
    setMail('');
    try {
      const response = await fetch('/api/studforge/leads', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'business', ...fields }),
      });
      if (response.ok) {
        setState('sent');
        return;
      }
      const result = (await response.json().catch(() => ({}))) as { error?: string; offline?: boolean };
      // Never lose what someone typed: hand the same answers to their mail app.
      if (result.offline) {
        const text = [...questions.map(([key, label]) => `${label} ${fields[key]}`), `Needed by: ${fields.deadline || 'No date yet'}`];
        setMail(
          'mailto:tony@tonytoubia.com?subject=' +
            encodeURIComponent('StudForge project estimate') +
            '&body=' +
            encodeURIComponent(text.join('\n')),
        );
      }
      setError(result.error ?? 'That didn’t send. Please try again.');
    } catch {
      setError('That didn’t send. Check your connection and try again.');
    }
    setState('idle');
  }
  if (state === 'sent')
    return (
      <p role="status" className={styles.empty}>
        Got it. We’ll reply by email with questions or a first estimate.
      </p>
    );
  return (
    <form className={styles.form} onSubmit={send}>
      {questions.map(([key, label]) => (
        <label key={key}>
          {label}
          <select name={key} required defaultValue="">
            <option value="" disabled>
              Choose one
            </option>
            {choices[key].map((choice) => (
              <option key={choice}>{choice}</option>
            ))}
          </select>
        </label>
      ))}
      <label>
        Needed by (optional)
        <input type="date" name="deadline" />
      </label>
      <label className={styles.wide}>
        Work email
        <input type="email" name="contact" autoComplete="email" maxLength={254} required />
      </label>
      <label className={styles.trap} aria-hidden="true">
        Leave this empty
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
      <p role="alert" className={styles.wide}>
        {error}
      </p>
      <div className={`${styles.actions} ${styles.wide}`}>
        <button className={styles.primary} disabled={state === 'sending'}>
          {state === 'sending' ? 'Sending…' : 'Get an estimate'}
        </button>
        {mail && (
          <a className={styles.secondary} href={mail}>
            Email it instead
          </a>
        )}
      </div>
      <p className={styles.wide}>We use your email only to answer this request.</p>
    </form>
  );
}
