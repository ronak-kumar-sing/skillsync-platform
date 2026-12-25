'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { useCollaborationSocket } from './useSocket';
import { useAuth } from './useAuth';
import {
  CollaborationSession,
  CodeEditorState,
  WhiteboardState,
  ScreenShareState,
  ChatState,
  ChatMessage,
  ChatParticipant,
  CodeChange,
  CodeChangeEvent,
  DrawEvent,
} from '@/types';

/**
 * Client side of the `/collaboration` namespace. Event names and payloads must
 * match the handlers in `src/lib/socket-server.ts` and `src/lib/call-signaling.ts`.
 */

interface UseCollaborationOptions {
  sessionId: string;
  autoJoin?: boolean;
}

interface UseCollaborationReturn {
  // Session state
  session: CollaborationSession | null;
  isConnected: boolean;
  isInSession: boolean;
  isLoading: boolean;
  error: string | null;
  participants: ChatParticipant[];
  messages: ChatMessage[];

  // Code editor
  codeState: CodeEditorState;
  updateCode: (event: CodeChangeEvent) => void;
  sendCodeChange: (changes: unknown, version: number) => void;
  setCursorPosition: (line: number, column: number) => void;
  changeLanguage: (language: string) => void;

  // Whiteboard
  whiteboardState: WhiteboardState;
  drawOnWhiteboard: (event: DrawEvent) => void;
  sendWhiteboardDraw: (drawData: unknown) => void;
  clearWhiteboard: () => void;
  setWhiteboardTool: (tool: unknown) => void;

  // Screen sharing
  screenShareState: ScreenShareState;
  startScreenShare: () => Promise<void>;
  stopScreenShare: () => void;

  // Chat
  chatState: ChatState;
  sendMessage: (content: string, type?: 'text' | 'code') => void;
  startTyping: () => void;
  stopTyping: () => void;
  shareFile: (file: File) => Promise<void>;
  markAsRead: () => void;

  // Session management
  joinSession: () => void;
  leaveSession: () => void;
  clearError: () => void;
}

/** Apply line/column range edits to a document. Positions past the end are clamped. */
export function applyCodeChanges(content: string, changes: CodeChange[]): string {
  return changes.reduce((text, change) => {
    const lines = text.split('\n');
    const offset = (line: number, column: number) => {
      if (line >= lines.length) return text.length;
      const before = lines.slice(0, line).reduce((sum, l) => sum + l.length + 1, 0);
      return before + Math.min(column, lines[line].length);
    };
    const start = offset(change.startLine, change.startColumn);
    const end = change.type === 'insert' ? start : offset(change.endLine, change.endColumn);
    const inserted = change.type === 'delete' ? '' : change.text;
    return text.slice(0, start) + inserted + text.slice(end);
  }, content);
}

function applyDraw(state: WhiteboardState, event: DrawEvent): WhiteboardState {
  if (!event?.element) return state;
  const others = state.elements.filter(el => el.id !== event.element.id);
  return {
    ...state,
    elements: event.action === 'delete' ? others : [...others, event.element],
  };
}

export function useCollaboration({
  sessionId,
  autoJoin = true
}: UseCollaborationOptions): UseCollaborationReturn {
  const { socket, isConnected, error: socketError, clearError: clearSocketError } = useCollaborationSocket();
  const { user } = useAuth();
  const userIdRef = useRef(user?.id);
  userIdRef.current = user?.id;

  const [isInSession, setIsInSession] = useState(false);
  const [participants, setParticipants] = useState<ChatParticipant[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [codeState, setCodeState] = useState<CodeEditorState>({
    content: '',
    language: 'javascript',
    cursorPosition: { line: 0, column: 0 },
    selections: [],
    participants: []
  });

  const [whiteboardState, setWhiteboardState] = useState<WhiteboardState>({
    elements: [],
    participants: [],
    canvasSize: { width: 800, height: 600 },
    zoom: 1,
    pan: { x: 0, y: 0 }
  });

  const [screenShareState, setScreenShareState] = useState<ScreenShareState>({
    isSharing: false,
    quality: 'medium',
    hasAudio: false
  });

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isTyping, setIsTyping] = useState<Record<string, boolean>>({});
  const [unreadCount, setUnreadCount] = useState(0);

  const socketRef = useRef(socket);
  socketRef.current = socket;
  const joinedRef = useRef(false);
  const screenStreamRef = useRef<MediaStream | null>(null);

  /** socket.io buffers events while it is still connecting */
  const send = useCallback((event: string, payload: Record<string, unknown> = {}) => {
    socketRef.current?.emit(event, { sessionId, ...payload });
  }, [sessionId]);

  const joinSession = useCallback(() => {
    if (!socketRef.current) return;
    joinedRef.current = true;
    setIsInSession(true);
    setError(null);
    send('join_session');
  }, [send]);

  const stopScreenShare = useCallback(() => {
    if (!screenStreamRef.current) return;
    screenStreamRef.current.getTracks().forEach(track => track.stop());
    screenStreamRef.current = null;
    send('screen_share_stop');
    setScreenShareState(prev => ({ ...prev, isSharing: false, sharerUserId: undefined, hasAudio: false }));
  }, [send]);

  const leaveSession = useCallback(() => {
    if (!joinedRef.current) return;
    stopScreenShare();
    send('leave_session');
    joinedRef.current = false;
    setIsInSession(false);
    setParticipants([]);
  }, [send, stopScreenShare]);

  // Server events
  useEffect(() => {
    if (!socket) return;
    let dropped = false;

    const handlers: Record<string, (data: any) => void> = {
      connect: () => {
        // Rooms are lost when the connection drops
        if (dropped && joinedRef.current) send('join_session');
        dropped = false;
      },
      disconnect: () => { dropped = true; },
      session_error: (data) => {
        joinedRef.current = false;
        setIsInSession(false);
        setError(data?.message || 'Could not join the session');
      },
      user_joined_session: ({ userId }) => {
        setParticipants(prev => [
          ...prev.filter(p => p.userId !== userId),
          { userId, username: 'Partner', isOnline: true },
        ]);
      },
      user_left_session: ({ userId }) => {
        setParticipants(prev => prev.filter(p => p.userId !== userId));
      },
      code_change: ({ changes }) => {
        if (!Array.isArray(changes)) return;
        setCodeState(prev => ({ ...prev, content: applyCodeChanges(prev.content, changes) }));
      },
      whiteboard_draw: ({ drawData }) => {
        setWhiteboardState(prev => applyDraw(prev, drawData));
      },
      whiteboard_clear: () => {
        setWhiteboardState(prev => ({ ...prev, elements: [] }));
      },
      screen_share_start: ({ fromUserId }) => {
        setScreenShareState(prev => ({ ...prev, isSharing: true, sharerUserId: fromUserId }));
      },
      screen_share_stop: () => {
        setScreenShareState(prev => ({ ...prev, isSharing: false, sharerUserId: undefined }));
      },
      chat_message: (data) => {
        const mine = data.fromUserId === userIdRef.current;
        setMessages(prev => [...prev, {
          id: data.id,
          userId: data.fromUserId,
          username: mine ? 'You' : 'Partner',
          content: data.message,
          type: data.messageType,
          timestamp: new Date(data.timestamp),
        }]);
        if (!mine) setUnreadCount(count => count + 1);
      },
      user_typing: ({ userId, isTyping: typing }) => {
        setIsTyping(prev => ({ ...prev, [userId]: typing }));
      },
    };

    Object.entries(handlers).forEach(([event, handler]) => socket.on(event, handler));
    return () => {
      Object.entries(handlers).forEach(([event, handler]) => socket.off(event, handler));
    };
  }, [socket, send]);

  useEffect(() => {
    if (autoJoin && isConnected && !joinedRef.current) joinSession();
  }, [autoJoin, isConnected, joinSession]);

  // Leave only when the component goes away
  const leaveRef = useRef(leaveSession);
  leaveRef.current = leaveSession;
  useEffect(() => () => leaveRef.current(), []);

  // Code editor
  const sendCodeChange = useCallback((changes: unknown, version: number) => {
    send('code_change', { changes, version });
  }, [send]);

  const updateCode = useCallback((event: CodeChangeEvent) => {
    // The server relays to the partner only, so apply the edit here as well
    setCodeState(prev => ({ ...prev, content: applyCodeChanges(prev.content, event.changes) }));
    sendCodeChange(event.changes, event.timestamp);
  }, [sendCodeChange]);

  const setCursorPosition = useCallback((line: number, column: number) => {
    send('cursor_position', { position: { line, column } });
  }, [send]);

  const changeLanguage = useCallback((language: string) => {
    setCodeState(prev => ({ ...prev, language }));
  }, []);

  // Whiteboard
  const sendWhiteboardDraw = useCallback((drawData: unknown) => {
    send('whiteboard_draw', { drawData });
  }, [send]);

  const drawOnWhiteboard = useCallback((event: DrawEvent) => {
    setWhiteboardState(prev => applyDraw(prev, event));
    sendWhiteboardDraw(event);
  }, [sendWhiteboardDraw]);

  const clearWhiteboard = useCallback(() => {
    setWhiteboardState(prev => ({ ...prev, elements: [] }));
    send('whiteboard_clear');
  }, [send]);

  const setWhiteboardTool = useCallback(() => {
    // The selected tool is local to each participant
  }, []);

  // Screen sharing: tells the partner you are sharing. The picture itself is
  // sent by the video call, not by this hook.
  const startScreenShare = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      screenStreamRef.current = stream;
      send('screen_share_start');
      stream.getVideoTracks()[0]?.addEventListener('ended', stopScreenShare);
      setScreenShareState(prev => ({
        ...prev,
        isSharing: true,
        streamId: stream.id,
        hasAudio: stream.getAudioTracks().length > 0
      }));
    } catch (err) {
      console.error('Failed to start screen share:', err);
    }
  }, [send, stopScreenShare]);

  // Chat
  const sendMessage = useCallback((content: string, type: 'text' | 'code' = 'text') => {
    send('chat_message', { message: content, messageType: type });
  }, [send]);

  const startTyping = useCallback(() => send('typing_start'), [send]);
  const stopTyping = useCallback(() => send('typing_stop'), [send]);

  const shareFile = useCallback(async (file: File) => {
    // There is no file storage behind the chat, so say so instead of pretending
    setMessages(prev => [...prev, {
      id: `local-${Date.now()}`,
      userId: 'system',
      username: 'SkillSync',
      content: `File sharing is not available yet, so ${file.name} was not sent.`,
      type: 'system',
      timestamp: new Date(),
    }]);
  }, []);

  const markAsRead = useCallback(() => setUnreadCount(0), []);
  const clearError = useCallback(() => {
    setError(null);
    clearSocketError();
  }, [clearSocketError]);

  return {
    session: null,
    isConnected,
    isInSession,
    isLoading: false,
    error: error || socketError,
    participants,
    messages,

    codeState,
    updateCode,
    sendCodeChange,
    setCursorPosition,
    changeLanguage,

    whiteboardState,
    drawOnWhiteboard,
    sendWhiteboardDraw,
    clearWhiteboard,
    setWhiteboardTool,

    screenShareState,
    startScreenShare,
    stopScreenShare,

    chatState: { messages, participants, isTyping, unreadCount },
    sendMessage,
    startTyping,
    stopTyping,
    shareFile,
    markAsRead,

    joinSession,
    leaveSession,
    clearError
  };
}
