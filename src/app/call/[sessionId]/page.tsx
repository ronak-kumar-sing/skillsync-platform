'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { VideoCallComponent } from '@/components/features/VideoCallComponent';
import { GlassCard } from '@/components/ui/GlassCard';
import { GlassButton } from '@/components/ui/GlassButton';

interface CallSession {
  id: string;
  status: string;
  isInitiator: boolean;
  partnerName: string;
}

const authHeaders = () => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${localStorage.getItem('accessToken')}`,
});

export default function CallPage() {
  const { sessionId } = useParams<{ sessionId: string }>()!;
  const router = useRouter();
  const [session, setSession] = useState<CallSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [callError, setCallError] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    fetch(`/api/sessions/${sessionId}`, { headers: authHeaders() })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load the session');
        if (data.session.status === 'completed' || data.session.status === 'cancelled') {
          throw new Error('This session has already ended');
        }
        setSession(data.session);
      })
      .catch((e: Error) => setError(e.message));
  }, [sessionId]);

  const complete = (body: { rating?: number }) =>
    fetch(`/api/sessions/${sessionId}/complete`, {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify(body),
    }).catch((e) => console.error('Could not end the session:', e));

  const handleCallEnd = () => {
    setEnded(true);
    void complete({});
  };

  const rate = async (rating: number) => {
    await complete({ rating });
    router.push('/dashboard');
  };

  if (error || ended) {
    return (
      <main className="min-h-screen bg-black flex items-center justify-center p-4">
        <GlassCard className="p-8 text-center max-w-sm w-full space-y-4">
          <h1 className="text-xl font-semibold text-white">
            {error ?? `How was your session with ${session?.partnerName}?`}
          </h1>
          {!error && (
            <div className="flex justify-center gap-2">
              {[1, 2, 3, 4, 5].map((rating) => (
                <GlassButton
                  key={rating}
                  variant="ghost"
                  onClick={() => rate(rating)}
                  aria-label={`Rate ${rating} out of 5`}
                >
                  {rating}
                </GlassButton>
              ))}
            </div>
          )}
          <Link href="/dashboard" className="block text-white/70 underline">
            {error ? 'Back to dashboard' : 'Skip rating'}
          </Link>
        </GlassCard>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="min-h-screen bg-black flex items-center justify-center">
        <p className="text-white/70">Loading session...</p>
      </main>
    );
  }

  return (
    <main className="h-screen bg-black p-2 flex flex-col gap-2">
      <p className="text-center text-white/70 text-sm">Session with {session.partnerName}</p>
      {callError && (
        <p role="alert" className="text-center text-red-400 text-sm">
          {callError}
        </p>
      )}
      <VideoCallComponent
        sessionId={session.id}
        isInitiator={session.isInitiator}
        onCallEnd={handleCallEnd}
        onError={setCallError}
        className="flex-1"
      />
    </main>
  );
}
