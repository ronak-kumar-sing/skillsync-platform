'use client';

import React, { useEffect, useState } from 'react';
import { CollaborativeWorkspace } from '@/components/features';
import { GlassCard } from '@/components/ui/GlassCard';

export default function CollaborativeToolsDemo() {
  // The tools only work inside a real session that you are part of
  const [sessionId, setSessionId] = useState<string | null>(null);

  useEffect(() => {
    setSessionId(new URLSearchParams(window.location.search).get('session'));
  }, []);

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-900 via-blue-900 to-indigo-900 p-4">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <GlassCard className="mb-6 p-6">
          <div className="text-center">
            <h1 className="text-3xl font-bold text-white mb-2">
              Collaborative Tools Demo
            </h1>
            <p className="text-white/70">
              Experience real-time code editing, whiteboard collaboration, screen sharing, and chat
            </p>
          </div>
        </GlassCard>

        {/* Collaborative Workspace */}
        <div className="h-[calc(100vh-200px)]">
          {sessionId ? (
            <CollaborativeWorkspace sessionId={sessionId} className="h-full" />
          ) : (
            <GlassCard className="p-8 text-center text-white/80">
              Find a partner on the Match page, then both of you open this page with
              <code className="mx-1">?session=</code>followed by the session ID from the call address.
            </GlassCard>
          )}
        </div>

        {/* Instructions */}
        <GlassCard className="mt-6 p-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 text-sm text-white/80">
            <div>
              <h3 className="font-semibold text-white mb-2">💻 Code Editor</h3>
              <p>A shared code editor. What you type shows up for your partner.</p>
            </div>
            <div>
              <h3 className="font-semibold text-white mb-2">🎨 Whiteboard</h3>
              <p>Draw diagrams and sketches together.</p>
            </div>
            <div>
              <h3 className="font-semibold text-white mb-2">🖥️ Screen Share</h3>
              <p>Tells your partner you are sharing. Use the video call to show your screen.</p>
            </div>
            <div>
              <h3 className="font-semibold text-white mb-2">💬 Chat</h3>
              <p>Text messages and code snippets between the two of you.</p>
            </div>
          </div>
        </GlassCard>
      </div>
    </div>
  );
}