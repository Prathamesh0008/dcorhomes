"use client";
import { useState, type FormEvent } from 'react';
import { buttonClass, Field, PasswordField, Feedback } from './FormControls';
type Mode = 'login' | 'signup' | 'forgot-password' | 'reset-password';
export default function AuthForm({ mode, returnTo, resetToken }: { mode: Mode; returnTo?: 'studio' | 'designs'; resetToken?: string }) {
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [completed, setCompleted] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const values = new FormData(event.currentTarget); setBusy(true); setMessage('');
    try {
      const newPassword = values.get('newPassword');
      if (mode === 'reset-password' && newPassword !== values.get('confirmPassword')) throw Error('The passwords do not match.');
      const endpoint = mode === 'login' ? '/api/auth/sign-in/username' : mode === 'forgot-password' ? '/api/account/password-reset/request' : '/api/account/password-reset/complete';
      const body = mode === 'login' ? { username: String(values.get('userId') || '').trim(), password: values.get('password') }
        : mode === 'forgot-password' ? { email: String(values.get('email') || '').trim() }
          : { token: resetToken, newPassword };
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json();
      if (!response.ok) throw Error(result.message || result.error || 'Unable to sign in. Check your User ID and password.');
      if (mode === 'login') window.location.assign(returnTo ? '/admin/login?returnTo=' + returnTo : '/admin');
      else if (mode === 'forgot-password') setMessage(result.message);
      else {
        setCompleted(true);
        setMessage(result.confirmationEmailSent
          ? 'Your password has been updated. A confirmation email was sent to your registered address.'
          : 'Your password has been updated, but we could not send the confirmation email. Contact sales@dcorhome.com if you did not make this change.');
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to sign in. Please try again.'); }
    finally { setBusy(false); }
  }
  if (mode === 'forgot-password') return <form onSubmit={submit} className="space-y-6">
    <Field label="REGISTERED EMAIL" name="email" type="email" autoComplete="email" required maxLength={200}/>
    <Feedback>{message}</Feedback>
    <button disabled={busy} className={`${buttonClass} w-full`}>{busy ? 'Sending request…' : 'REQUEST RESET APPROVAL'}</button>
    <p className="text-[13px] leading-6 text-muted">An administrator must approve every password reset before a link is emailed. <a href="/admin/login" className="underline">Back to Login</a></p>
  </form>;
  if (mode === 'reset-password') {
    if (completed) return <div className="space-y-6"><Feedback>{message}</Feedback><a href="/admin/login" className={`${buttonClass} w-full`}>BACK TO SIGN IN</a></div>;
    if (!resetToken) return <div className="space-y-6"><Feedback>This reset link is missing or invalid. Request a new reset approval.</Feedback><a href="/forgot-password" className={`${buttonClass} w-full`}>REQUEST RESET APPROVAL</a></div>;
    return <form onSubmit={submit} className="space-y-6">
      <PasswordField label="NEW PASSWORD" name="newPassword" autoComplete="new-password" required minLength={12} maxLength={128}/>
      <PasswordField label="CONFIRM NEW PASSWORD" name="confirmPassword" autoComplete="new-password" required minLength={12} maxLength={128}/>
      <Feedback>{message}</Feedback>
      <button disabled={busy} className={`${buttonClass} w-full`}>{busy ? 'Updating password…' : 'UPDATE PASSWORD'}</button>
    </form>;
  }
  if (mode !== 'login') return <p className="text-[15px] leading-7 text-muted">Accounts are managed privately by our team. Contact <a href="mailto:sales@dcorhome.com" className="underline">sales@dcorhome.com</a> for assistance. <a href="/admin/login" className="underline">Back to Login</a></p>;
  return <form onSubmit={submit} className="space-y-6">
    <Field label="USER ID" name="userId" autoComplete="username" required minLength={3} maxLength={30} spellCheck={false} autoCapitalize="none"/>
    <PasswordField label="PASSWORD" name="password" autoComplete="current-password" required maxLength={128}/>
    <Feedback>{message}</Feedback>
    <button disabled={busy} className={`${buttonClass} w-full`}>{busy ? 'Signing in…' : 'SIGN IN'}</button>
    <p className="text-[13px] leading-6 text-muted"><a href="/forgot-password" className="underline">Request password reset approval</a></p>
    <p className="text-[13px] leading-6 text-muted">Access is available to authorized Dcorhome administrators only. Please contact our team for account assistance. <a href="mailto:sales@dcorhome.com" className="underline">sales@dcorhome.com</a></p>
  </form>;
}
