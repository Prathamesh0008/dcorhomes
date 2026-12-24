"use client";
import { useAdminData } from '@/components/admin/AdminData';
import { RowsSkeleton, StatSkeleton } from '@/components/admin/AdminSkeleton';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Plus, Search, MoreHorizontal, X, Copy, RefreshCw, Users, UserCheck, ShieldCheck, Trash2 } from 'lucide-react';
import { passwordProblem, generatePassword } from '@/lib/password-policy';
import PasswordStrength from './PasswordStrength';

type Member = { id: string; userId: string; fullName: string; email: string; role: string; status: string; mustChangePassword: boolean; invitationStatus: 'pending' | 'sending' | 'sent' | 'email_failed' | 'completed' | null; passwordResetStatus: 'pending' | 'sending' | 'approved' | 'email_failed' | 'completed' | null; createdAt: string; lastLoginAt: string | null; createdBy: string | null };
type Panel = { kind: 'create' } | { kind: 'edit' | 'password' | 'disable' | 'enable' | 'revoke-sessions' | 'approve-reset' | 'retry-reset' | 'resend-invitation' | 'delete-user'; user: Member };
const input = 'mt-1.5 h-11 w-full rounded-lg border border-[#dce1d7] bg-white px-3 text-sm text-ink outline-none focus:border-ink focus:ring-2 focus:ring-[#244536]/10 disabled:bg-[#f2f3ed]';
const primary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-ink px-5 text-sm font-medium text-paper hover:opacity-90 disabled:cursor-wait disabled:opacity-50';
const secondary = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-[#dce1d7] px-3 text-sm hover:bg-[#eef1e9] disabled:opacity-50';
function Badge({ children, green = false }: { children: ReactNode; green?: boolean }) { return <span className={`inline-flex rounded-md px-2 py-1 text-[11px] font-medium ${green ? 'bg-[#e9f0e6] text-[#355c3e]' : 'bg-[#efeee7] text-[#696b60]'}`}>{children}</span>; }
function Modal({ title, children, close, busy }: { title: string; children: ReactNode; close: () => void; busy: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current!; const previous = document.activeElement as HTMLElement | null; dialog.showModal(); const overflow = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { dialog.close(); document.body.style.overflow = overflow; previous?.focus(); }; }, []);
  return <dialog ref={ref} aria-labelledby="user-dialog-title" onCancel={e => { e.preventDefault(); if (!busy) close(); }} className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border border-[#dce1d7] bg-white p-0 text-ink shadow-2xl backdrop:bg-[#122b20]/45"><div className="flex items-center justify-between border-b border-[#e4e6dd] px-6 py-4"><h2 id="user-dialog-title" className="text-xl font-medium tracking-tight">{title}</h2><button type="button" disabled={busy} onClick={close} aria-label="Close dialog" className="flex size-10 items-center justify-center rounded-lg hover:bg-[#eef1e9]"><X size={18}/></button></div><div className="p-6">{children}</div></dialog>;
}
function Actions({ user, choose, lastAdmin, busy, currentUserId }: { currentUserId: string; user: Member; choose: (panel: Panel) => void; lastAdmin: boolean; busy: boolean }) {
  const [open, setOpen] = useState(false), ref = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!open) return; const dismiss = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); }; document.addEventListener('pointerdown', dismiss); return () => document.removeEventListener('pointerdown', dismiss); }, [open]);
  const options: { label: string; panel: Panel }[] = [
    { label: 'View / Edit', panel: { kind: 'edit', user } },
    { label: 'Change Password', panel: { kind: 'password', user } },
    { label: 'Revoke Sessions', panel: { kind: 'revoke-sessions', user } },
    ...(user.invitationStatus === 'email_failed' ? [{ label: 'Resend Invitation', panel: { kind: 'resend-invitation' as const, user } }] : []),
    ...(user.passwordResetStatus === 'pending' ? [{ label: 'Approve Password Reset', panel: { kind: 'approve-reset' as const, user } }] : []),
    ...(user.passwordResetStatus === 'email_failed' ? [{ label: 'Retry Reset Email', panel: { kind: 'retry-reset' as const, user } }] : []),
    { label: user.status === 'active' ? 'Disable' : 'Enable', panel: { kind: user.status === 'active' ? 'disable' : 'enable', user } },
    { label: 'Delete User', panel: { kind: 'delete-user', user } },
  ];
  return <div ref={ref} className="relative inline-block text-left" onKeyDown={e => { if (e.key === 'Escape') { setOpen(false); ref.current?.querySelector('button')?.focus(); } }}><button type="button" aria-label={`Actions for ${user.userId}`} aria-expanded={open} disabled={busy} onClick={() => setOpen(!open)} className="flex size-10 items-center justify-center rounded-lg text-muted hover:bg-[#e9eee5]"><MoreHorizontal size={20}/></button>{open && <div className="absolute right-0 top-10 z-20 w-52 rounded-xl border border-[#dce1d7] bg-[#fffffc] p-1.5 shadow-xl">{options.map(({ panel, label }) => <button key={panel.kind} type="button" disabled={(panel.kind === 'disable' && lastAdmin) || (panel.kind === 'delete-user' && (lastAdmin || user.id === currentUserId))} title={panel.kind === 'disable' && lastAdmin ? 'The last active administrator cannot be disabled.' : undefined} onClick={() => { setOpen(false); choose(panel); }} className={`block min-h-10 w-full rounded-md px-3 text-left text-sm hover:bg-[#f0f3eb] disabled:cursor-not-allowed disabled:opacity-40 ${panel.kind === 'disable' || panel.kind === 'delete-user' ? 'text-[#99463b]' : ''}`}>{panel.kind === 'delete-user' && <Trash2 size={15} className="mr-2 inline-block"/>}{label}</button>)}</div>}</div>;
}
export default function UserManagement() {
  const adminData = useAdminData();
  const { currentUserId } = adminData;
  const [users, setUsers] = useState<Member[]>([]), [loading, setLoading] = useState(true), [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState(''), [filter, setFilter] = useState('all'), [panel, setPanel] = useState<Panel | null>(null);
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState(''), [error, setError] = useState('');
  const [password, setPassword] = useState(''), [visible, setVisible] = useState(false), [copied, setCopied] = useState(false);
  const [createdMember, setCreatedMember] = useState<{ userId: string; fullName: string; email: string; invitationStatus: 'sent' | 'email_failed' } | null>(null);
  const load = useCallback(async () => {
    setLoadError('');
    try { setUsers((await adminData.read<{ users: Member[] }>('/api/admin/users')).users); }
    catch (error) { setLoadError(error instanceof Error ? error.message : 'Unable to load users.'); }
    finally { setLoading(false); }
  }, [adminData]);
  useEffect(() => { void load(); }, [load]);
  function close() { setPanel(null); setCreatedMember(null); setPassword(''); setError(''); setVisible(false); setCopied(false); }
  function choose(next: Panel) {
    if (next.kind === 'password' && next.user.id === currentUserId) { window.location.assign('/admin/change-password'); return; }
    close(); setNotice(''); setPanel(next);
  }
  const active = users.filter(u => u.status === 'active').length, admins = users.filter(u => u.status === 'active' && u.role === 'admin').length;
  const filtered = users.filter(u => (filter === 'all' || u.status === filter) && `${u.userId} ${u.fullName} ${u.email}`.toLowerCase().includes(query.trim().toLowerCase()));
  async function copy(value: string) { try { await navigator.clipboard.writeText(value); setCopied(true); } catch { setError('Copy unavailable. Use Show and copy the password manually.'); } }
  function generate() {
    try { setPassword(generatePassword(panel && 'user' in panel ? { userId: panel.user.userId, name: panel.user.fullName, email: panel.user.email } : {})); setCopied(false); setError(''); }
    catch { setError('Unable to generate a strong password. Please try again.'); }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!panel || busy) return;
    const data = Object.fromEntries(new FormData(event.currentTarget)), kind = panel.kind;
    if (panel.kind === 'password') { const problem = passwordProblem(password, { userId: panel.user.userId, name: panel.user.fullName, email: panel.user.email }); if (problem) { setError(problem); return; } }
    setBusy(true); setError('');
    let deliveryFailed = false;
    try {
      const approvalAction = kind === 'approve-reset' ? 'approve-password-reset' : kind === 'retry-reset' ? 'retry-password-reset' : kind === 'resend-invitation' ? 'retry-user-invitation' : kind;
      const response = await fetch(kind === 'create' ? '/api/admin/users' : `/api/admin/users/${'user' in panel ? panel.user.id : ''}`, { method: kind === 'create' ? 'POST' : 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(kind === 'create' ? data : kind === 'edit' ? { ...data, action: 'edit' } : kind === 'password' ? { action: 'reset-password', newPassword: password } : { action: approvalAction }) });
      const result = await response.json(); if (!response.ok) { deliveryFailed = response.status === 503 && (kind === 'approve-reset' || kind === 'retry-reset' || kind === 'resend-invitation'); throw Error(result.error || 'Unable to update user.'); }
      const selfRevoked = 'user' in panel && panel.user.id === currentUserId && ['password', 'revoke-sessions', 'disable'].includes(kind);
      if (kind === 'create') { setCreatedMember({ userId: String(data.userId), fullName: String(data.fullName), email: String(data.email), invitationStatus: result.invitationStatus }); }
      else { close(); setNotice(kind === 'delete-user' ? 'User permanently deleted.' : kind === 'password' ? 'Password changed. Previous sessions revoked; a password change is required at next login.' : kind === 'edit' ? 'User details saved.' : kind === 'approve-reset' || kind === 'retry-reset' ? result.emailStatus === 'already-sent' ? 'This reset link was already sent. No duplicate email was sent.' : `Resend accepted the password reset email (ID: ${result.messageId}).` : kind === 'resend-invitation' ? result.emailStatus === 'already-sent' ? 'This invitation was already sent. No duplicate email was sent.' : `Resend accepted the invitation email (ID: ${result.messageId}).` : 'Account updated. Previous sessions revoked.'); }
      adminData.invalidate('/api/admin/users');
      if (selfRevoked) { window.location.assign('/admin/login'); return; }
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update user.');
      if (deliveryFailed && 'user' in panel && (kind === 'approve-reset' || kind === 'retry-reset')) setPanel({ kind: 'retry-reset', user: { ...panel.user, passwordResetStatus: 'email_failed' } });
      adminData.invalidate('/api/admin/users');
      await load();
    } finally { setBusy(false); }
  }
  const lastLogin = (u: Member) => u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never signed in';
  const role = (u: Member) => <Badge green={u.role === 'admin'}>{u.role === 'admin' ? 'Admin' : 'User'}</Badge>;
  const status = (u: Member) => <Badge green={u.status === 'active'}>{u.status === 'active' ? 'Active' : 'Disabled'}</Badge>;
  const resetBadge = (u: Member) => {
    const label = u.passwordResetStatus === 'pending' ? 'Reset requested' : u.passwordResetStatus === 'sending' ? 'Reset email sending' : u.passwordResetStatus === 'approved' ? 'Reset email sent' : u.passwordResetStatus === 'email_failed' ? 'Reset email failed' : '';
    return label ? <span className={`ml-2 inline-flex rounded-md px-2 py-1 text-[10px] font-medium ${u.passwordResetStatus === 'approved' ? 'bg-[#e9f0e6] text-[#355c3e]' : 'bg-[#f5eddc] text-[#78531a]'}`}>{label}</span> : null;
  };
  const invitationBadge = (u: Member) => {
    const label = u.invitationStatus === 'email_failed' ? 'Invitation email failed' : u.invitationStatus === 'sending' ? 'Invitation sending' : u.invitationStatus === 'sent' ? 'Invitation sent' : '';
    return label ? <span className={`ml-2 inline-flex rounded-md px-2 py-1 text-[10px] font-medium ${u.invitationStatus === 'sent' ? 'bg-[#e9f0e6] text-[#355c3e]' : 'bg-[#f5eddc] text-[#78531a]'}`}>{label}</span> : null;
  };
  const actions = (u: Member) => <Actions currentUserId={currentUserId} user={u} choose={choose} busy={busy} lastAdmin={u.role === 'admin' && u.status === 'active' && admins <= 1}/>;
  const title = createdMember ? 'User created' : panel?.kind === 'create' ? 'Add User' : panel?.kind === 'edit' ? 'User details' : panel?.kind === 'password' ? 'Change Password' : panel?.kind === 'approve-reset' ? 'Approve password reset?' : panel?.kind === 'retry-reset' ? 'Retry reset email?' : panel?.kind === 'resend-invitation' ? 'Resend invitation?' : panel?.kind === 'delete-user' ? 'Delete user permanently?' : panel?.kind === 'disable' ? 'Disable user?' : panel?.kind === 'enable' ? 'Enable user?' : 'Revoke sessions?';
  return <div className="w-full min-w-0 text-ink">
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><p className="mb-2 text-[10px] font-medium uppercase tracking-[0.22em] text-muted">Administration</p><h1 className="text-3xl font-medium tracking-tight">Team Members</h1><p className="mt-2 text-sm text-muted">Manage team members, roles and permissions.</p></div><button type="button" className={`${primary} shrink-0`} onClick={() => choose({ kind: 'create' })}><Plus size={16}/>Add User</button></div>
    <div className="mb-6 grid gap-3 sm:grid-cols-3">{([["Total Users", users.length, Users], ["Active Users", active, UserCheck], ["Administrators", users.filter(u => u.role === 'admin').length, ShieldCheck]] as const).map(([label, count, Icon]) => <div key={String(label)} className="flex items-center justify-between rounded-xl border border-[#DFE4DA] bg-white p-5 shadow-sm"><div><p className="text-sm text-[#738377]">{String(label)}</p><p className="mt-2 text-2xl font-medium">{loading ? <StatSkeleton/> : loadError ? '\u2014' : String(count)}</p></div><span className="grid size-11 place-items-center rounded-lg bg-[#E8F0E3] text-[#20372E]"><Icon size={20} strokeWidth={1.6}/></span></div>)}</div>
    {notice && <p role="status" className="mb-4 rounded-lg border border-[#cfddc8] bg-[#eef3e9] px-4 py-3 text-sm">{notice}</p>}
    {loadError && <div role="alert" className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-[#fbede8] px-4 py-3 text-sm"><p>{loadError}</p><button type="button" className="underline" onClick={() => void load()}>Retry</button></div>}
    <section aria-label="Users" className="rounded-xl border border-[#dce1d7] bg-white shadow-sm">
      <div className="flex flex-wrap items-baseline gap-2 px-5 pt-5"><h2 className="text-lg font-medium">Team Members</h2><span className="text-xs text-muted">{loading || loadError ? '' : `${users.length} users`}</span></div>
      <div className="flex flex-col gap-3 border-b border-[#e4e7de] p-4 sm:flex-row sm:items-center sm:justify-between"><label className="relative block sm:w-80"><Search size={16} className="absolute left-3 top-3 text-muted"/><span className="sr-only">Search users</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search name, User ID or email…" className={`${input} !mt-0 !h-10 pl-9`}/></label><div aria-label="Filter by status" className="flex w-fit rounded-lg bg-[#eff1e9] p-1">{[['all', 'All users'], ['active', 'Active'], ['disabled', 'Disabled']].map(([value, label]) => <button key={value} type="button" aria-pressed={filter === value} onClick={() => setFilter(value)} className={`min-h-9 rounded-md px-3 text-xs font-medium ${filter === value ? 'bg-white text-ink shadow-sm' : 'text-muted hover:text-ink'}`}>{label}</button>)}</div></div>
      {loading ? <RowsSkeleton label="Loading users"/> : filtered.length === 0 ? <div className="p-12 text-center"><p className="text-sm font-medium">{loadError ? 'Users unavailable' : 'No users found'}</p><p className="mt-1 text-xs text-muted">{loadError ? 'Retry loading your team above.' : 'Try another search or status filter.'}</p></div> : <>
        <table className="hidden w-full table-fixed text-left text-sm md:table"><thead className="border-b border-[#e4e7de] bg-[#F8F9F6] text-[10px] uppercase tracking-wider text-muted"><tr><th className="w-[40%] px-5 py-3 font-medium">Team member</th><th className="px-4 py-3 font-medium">Role</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Last login</th><th className="w-20 px-4 py-3 text-right font-medium">Actions</th></tr></thead><tbody className="divide-y divide-[#e8ebe2]">{filtered.map(u => <tr key={u.id} className="hover:bg-[#F8F9F6]"><td className="px-5 py-3"><div className="flex min-w-0 items-center gap-3"><span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-[#E8F0E3] text-xs font-medium text-[#355c3e]">{u.fullName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</span><div className="min-w-0"><p className="break-words font-medium">{u.fullName}{u.id === currentUserId && <span className="ml-2 text-[10px] font-normal text-muted">You</span>}{invitationBadge(u)}{resetBadge(u)}</p><p className="mt-1 break-words text-xs text-muted">{u.userId}</p></div></div></td><td className="px-4 py-3">{role(u)}</td><td className="px-4 py-3">{status(u)}</td><td className="px-4 py-3 text-xs text-muted">{lastLogin(u)}</td><td className="px-4 py-2 text-right">{actions(u)}</td></tr>)}</tbody></table>
        <div className="divide-y divide-[#e4e7de] md:hidden">{filtered.map(u => <article key={u.id} className="flex items-start justify-between gap-3 p-4"><div className="flex min-w-0 gap-3"><span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-full bg-[#E8F0E3] text-xs font-medium text-[#355c3e]">{u.fullName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase()}</span><div className="min-w-0"><p className="break-words text-sm font-medium">{u.fullName}{u.id === currentUserId && <span className="ml-2 text-[10px] text-muted">You</span>}{invitationBadge(u)}{resetBadge(u)}</p><p className="mt-1 break-words text-xs text-muted">{u.userId}</p><div className="my-2 flex flex-wrap gap-2">{role(u)}{status(u)}</div><p className="text-[11px] text-muted">Last login ? {lastLogin(u)}</p></div></div>{actions(u)}</article>)}</div>
      </>}
      <div className="border-t border-[#e4e7de] px-4 py-3 text-[11px] text-muted">Showing {filtered.length} of {users.length} users · Most recent 500 accounts</div>
    </section>
    {panel && <Modal title={title} close={close} busy={busy}>
      {error && <p role="alert" className="mb-4 rounded-lg bg-[#fbede8] p-3 text-sm text-[#8a382e]">{error}</p>}
      {createdMember ? <div className="space-y-4"><p className="text-sm">Account created for <strong>{createdMember.fullName}</strong> ({createdMember.userId}).</p><p className="text-sm">{createdMember.invitationStatus === 'sent' ? <>A secure, single-use password setup link was sent to <strong>{createdMember.email}</strong>.</> : <>The account is ready, but the invitation email could not be delivered to <strong>{createdMember.email}</strong>. Use the account actions to retry the invitation.</>}</p><p className="text-xs text-muted">The setup link expires in 30 minutes. The user can sign in after choosing a password.</p><button type="button" className={`${primary} w-full`} onClick={close}>Done</button></div> : <form onSubmit={submit} className="space-y-4">
        {(panel.kind === 'create' || panel.kind === 'edit') && <><label className="block text-xs font-medium">Name<input name="fullName" required minLength={2} maxLength={100} defaultValue={'user' in panel ? panel.user.fullName : ''} className={input} autoComplete="name"/></label><label className="block text-xs font-medium">User ID<input name="userId" required minLength={3} maxLength={30} pattern="[a-zA-Z0-9][a-zA-Z0-9_.\-]{2,29}" defaultValue={'user' in panel ? panel.user.userId : ''} readOnly={panel.kind === 'edit'} className={input} autoComplete="off"/></label><label className="block text-xs font-medium">Email<input name="email" required type="email" maxLength={200} defaultValue={'user' in panel ? panel.user.email : ''} className={input} autoComplete="email"/></label><label className="block text-xs font-medium">Role<select name="role" defaultValue={'user' in panel ? panel.user.role : 'user'} disabled={panel.kind === 'edit'} className={input}><option value="user">User</option><option value="admin">Administrator</option></select></label>{panel.kind === 'create' ? <p className="text-xs leading-5 text-muted">A single-use password setup link will be emailed to the registered address. Users access their account; administrators access the Admin Panel.</p> : <div className="space-y-2 text-xs text-muted"><p>User ID and role are fixed. Name and email can be updated.</p><p>Created {new Date(panel.user.createdAt).toLocaleDateString()} · {panel.user.mustChangePassword ? 'Password update required' : 'Password established'}</p><p className="break-all">Created by: {panel.user.createdBy || 'Not recorded'}</p></div>}</>}
        {(panel.kind === 'approve-reset' || panel.kind === 'retry-reset') && <p className="text-sm leading-6 text-muted">{panel.kind === 'approve-reset' ? 'Approve this request and email a one-time password reset link to' : 'Retry delivery of the approved password reset link for'} <strong className="text-ink">{panel.user.email}</strong>. The link expires in 30 minutes. Repeated approvals will not send duplicate emails.</p>}
        {panel.kind === 'resend-invitation' && <p className="text-sm leading-6 text-muted">Retry delivery of a secure, single-use password setup link to <strong className="text-ink">{panel.user.email}</strong>. The new link expires in 30 minutes.</p>}
        {panel.kind === 'password' && <><p className="text-sm text-muted">Set a new password for <strong className="text-ink">{panel.user.userId}</strong>.</p><label className="block text-xs font-medium">New password<input type={visible ? 'text' : 'password'} aria-describedby="admin-password-strength" value={password} onChange={e => { setPassword(e.target.value); setCopied(false); setError(''); }} required minLength={12} maxLength={128} autoComplete="new-password" className={`${input} font-mono`}/></label><PasswordStrength password={password} context={{ userId: panel.user.userId, name: panel.user.fullName, email: panel.user.email }} id="admin-password-strength"/><div className="flex flex-wrap gap-2"><button type="button" className={secondary} onClick={generate}><RefreshCw size={14}/>Generate</button><button type="button" className={secondary} aria-pressed={visible} onClick={() => setVisible(!visible)}>{visible ? 'Hide' : 'Show'}</button><button type="button" className={secondary} disabled={!password} onClick={() => void copy(password)}><Copy size={14}/>{copied ? 'Copied' : 'Copy Password'}</button></div><p className="text-xs leading-5 text-muted">Use 12–128 characters and a unique passphrase. Previous sessions will be revoked. The user must change this password at next login.</p>{panel.user.id === currentUserId && <p className="rounded-lg bg-[#f5eddc] p-3 text-xs">Changing your own password will sign you out.</p>}</>}
        {panel.kind === 'delete-user' && <p className="text-sm leading-6 text-muted">Permanently delete <strong className="text-ink">{panel.user.fullName} ({panel.user.userId})</strong>? Credentials, sessions and password reset tokens will be removed. This cannot be undone.</p>}
        {['disable', 'enable', 'revoke-sessions'].includes(panel.kind) && 'user' in panel && <p className="text-sm leading-6 text-muted">{panel.kind === 'disable' ? 'Disable access for' : panel.kind === 'enable' ? 'Restore access for' : 'Sign out all devices for'} <strong className="text-ink">{panel.user.userId}</strong>? Existing sessions will be invalidated.{panel.user.id === currentUserId ? ' This will sign you out.' : ''}</p>}
        <div className="flex justify-end gap-2 border-t border-[#e4e7de] pt-4"><button type="button" className={secondary} disabled={busy} onClick={close}>Cancel</button><button type="submit" className={panel.kind === 'delete-user' ? `${primary} !bg-[#b91c1c] !text-white` : primary} disabled={busy}>{busy ? 'Saving…' : panel.kind === 'create' ? 'Create User' : panel.kind === 'edit' ? 'Save changes' : panel.kind === 'password' ? 'Change Password' : panel.kind === 'approve-reset' ? 'Approve & Email Link' : panel.kind === 'retry-reset' || panel.kind === 'resend-invitation' ? 'Retry Email' : panel.kind === 'delete-user' ? 'Delete User' : 'Confirm'}</button></div>
      </form>}
    </Modal>}
  </div>;
}
