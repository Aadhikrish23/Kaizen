import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../contexts/AuthContext';
import { apiClient } from '../../api/client';
import { browserTimezone } from '../../utils/date';

export const RegisterForm: React.FC = () => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);
    try {
      const response = await apiClient.post('/auth/register', { 
        email, 
        password, 
        name: `${firstName} ${lastName}`.trim(),
        timezone: browserTimezone()
      });
      await register(response as any);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err?.message || 'Failed to register');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-kaizen-bg flex flex-col items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-emerald-500/5 blur-3xl rounded-full pointer-events-none"></div>

      <div className="w-full max-w-md relative z-10 space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-2">
          <div className="w-12 h-12 rounded-control bg-gradient-to-br from-emerald-500/20 to-emerald-600/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 font-extrabold font-display text-2xl shadow-glow-emerald">
            KZ
          </div>
          <h1 className="font-display font-extrabold text-2xl tracking-wider text-white">KAIZEN</h1>
          <span className="text-xs font-mono text-kaizen-subtle uppercase tracking-widest">Create your account</span>
        </div>

        <Card title="Start Your Journey" subtitle="Build progressive strength and precision nutrition" className="card-sheen shadow-subtle">
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 bg-rose-500/10 border border-rose-500/20 text-rose-400 text-xs font-mono rounded-control">
                {error}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <Input
                label="First Name"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="John"
                required
              />
              <Input
                label="Last Name"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Doe"
                required
              />
            </div>
            <Input
              label="Email Address"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              required
            />
            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Create a password"
              autoComplete="new-password"
              minLength={8}
              required
            />
            <p className="text-xs text-kaizen-muted">At least 8 characters.</p>
            <Button
              type="submit"
              variant="primary"
              className="w-full font-semibold shadow-glow-emerald py-2.5"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Creating Profile...' : 'Complete Registration'}
            </Button>
          </form>
          <div className="mt-6 text-center pt-4 border-t border-kaizen-border">
            <p className="text-xs font-mono text-kaizen-muted">
              Already have an athlete account?{' '}
              <Link to="/login" className="text-emerald-400 hover:text-emerald-300 font-semibold underline underline-offset-4">
                Login
              </Link>
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
};
