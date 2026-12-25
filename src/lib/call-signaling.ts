import type { Namespace, Socket } from 'socket.io';
import prisma from '@/lib/prisma';

const room = (sessionId: string) => `session:${sessionId}`;

async function findParticipantSession(sessionId: unknown, userId: string) {
  if (typeof sessionId !== 'string' || !/^[a-f0-9]{24}$/i.test(sessionId)) return null;
  return prisma.session.findFirst({
    where: {
      id: sessionId,
      OR: [{ initiatorId: userId }, { partnerId: userId }],
      status: { in: ['scheduled', 'active'] },
    },
  });
}

/**
 * Room membership for video calls.
 *
 * A socket may only join a session it participates in, and may only send
 * events to a session it has joined. When both participants are present the
 * room gets `session_ready`, which is the initiator's cue to send its offer.
 */
export function registerCallRoom(namespace: Namespace, socket: Socket): void {
  const userId: string = socket.data.userId;

  // Drops relayed events (offer, chat, whiteboard...) aimed at other rooms
  socket.use(([event, data], next) => {
    if (event !== 'join_session' && data?.sessionId && !socket.rooms.has(room(data.sessionId))) {
      return;
    }
    next();
  });

  socket.on('join_session', async (data: { sessionId?: string }) => {
    try {
      const session = await findParticipantSession(data?.sessionId, userId);
      if (!session) {
        socket.emit('session_error', { message: 'You cannot join this session' });
        return;
      }

      await socket.join(room(session.id));
      socket.to(room(session.id)).emit('user_joined_session', { userId });

      const members = await namespace.in(room(session.id)).fetchSockets();
      const present = new Set(members.map((member) => member.data.userId));
      if (!present.has(session.initiatorId) || !present.has(session.partnerId)) return;

      if (session.status === 'scheduled') {
        // The call really starts now; duration is measured from here
        await prisma.session.update({
          where: { id: session.id },
          data: { status: 'active', startTime: new Date() },
        });
      }
      namespace.to(room(session.id)).emit('session_ready', { sessionId: session.id });
    } catch (error) {
      console.error('Failed to join session:', error);
      socket.emit('session_error', { message: 'Could not join the session' });
    }
  });
}
