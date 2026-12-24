import React, { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Card } from '../../components/ui/Card';
import { useAuth, setAccessToken } from '../../contexts/AuthContext';
import { api } from '../../api/client';

/** Change the password (which signs out every other device) and sign out everywhere. */
export const SecuritySettings: React.FC = () => {
  const { logout, user } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [repeat, setRepeat] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const handleChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== repeat) return setMessage({ ok: false, text: 'The two new passwords are not the same.' });
    setBusy(true);
    setMessage(null);
    try {
      const res = await api.post<{ accessToken: string; message: string }>('/auth/change-password', { currentPassword: current, newPassword: next });
      localStorage.setItem('kaizen_access_token', res.accessToken);
      setAccessToken(res.accessToken);
      setCurrent('');
      setNext('');
      setRepeat('');
      setMessage({ ok: true, text: res.message });
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message || 'The password could not be changed. Please try again.' });
    } finally {
      setBusy(false);
    }
  };

  const handleSignOutEverywhere = async () => {
    if (!window.confirm('Sign out on all devices, including this one?')) return;
    setBusy(true);
    setMessage(null);
    try {
      await api.post('/auth/logout-all');
      await logout();
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message || 'That did not work. Please try again.' });
      setBusy(false);
    }
  };

  return (
    <Card title="Password & devices" subtitle="Changing your password signs out all other devices" className="card-sheen shadow-subtle">
      <form onSubmit={handleChange} className="space-y-4">
        <input type="email" autoComplete="username" value={user?.email ?? ''} readOnly hidden />
        <Input label="Current password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} required />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Input label="New password" type="password" autoComplete="new-password" minLength={8} value={next} onChange={(e) => setNext(e.target.value)} required />
          <Input label="Repeat new password" type="password" autoComplete="new-password" minLength={8} value={repeat} onChange={(e) => setRepeat(e.target.value)} required />
        </div>
        {message && <p role={message.ok ? 'status' : 'alert'} className={`text-sm ${message.ok ? 'text-emerald-400' : 'text-rose-400'}`}>{message.text}</p>}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" variant="secondary" disabled={busy}>Change password</Button>
          <Button type="button" variant="ghost" disabled={busy} onClick={handleSignOutEverywhere}>Sign out on all devices</Button>
        </div>
      </form>
    </Card>
  );
};
