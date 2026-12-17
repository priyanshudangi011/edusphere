'use client';

import React, { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bot,
  CheckCircle2,
  Send,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  X,
  XCircle,
} from 'lucide-react';
import { apiFetch, getApiBaseUrl, getStoredAccessToken } from '@/lib/api';

interface Citation {
  documentId: string;
  title: string;
  courseTitle: string;
  score: number;
  snippet: string;
}

interface ChatItem {
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: Citation[];
  isMock?: boolean;
  modelName?: string;
  promptVersion?: string;
  refused?: boolean;
}

interface ApprovalItem {
  id: string;
  toolName: string;
  status: string;
  expiresAt: string;
  proposedActionJson: {
    title: string;
    scheduledFor: string;
    channel?: string;
  };
}

export function AiAssistantDrawer({
  open,
  onClose,
  courseId,
  courseTitle,
}: {
  open: boolean;
  onClose: () => void;
  courseId?: string;
  courseTitle?: string;
}) {
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<ChatItem[]>([
    {
      role: 'assistant',
      content:
        'Hi! I am the EduSphere AI Learning Assistant. Ask me to explain course concepts, summarize lessons, generate practice questions, or propose a study reminder for your approval.',
      isMock: true,
    },
  ]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [agentBusy, setAgentBusy] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const approvalsQuery = useQuery({
    queryKey: ['ai-approvals'],
    queryFn: () => apiFetch<ApprovalItem[]>('/ai/agent/approvals'),
    enabled: open,
  });

  if (!open) return null;

  async function sendPrompt(promptText: string, mode: 'assistant' | 'summarize' | 'study_plan' | 'practice' = 'assistant') {
    if (!promptText.trim() || streaming) return;
    setErrorMsg(null);
    const userMessage: ChatItem = { role: 'user', content: promptText };
    setMessages((prev) => [...prev, userMessage, { role: 'assistant', content: '' }]);
    setInput('');
    setStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const token = getStoredAccessToken();
      const resp = await fetch(`${getApiBaseUrl()}/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        signal: controller.signal,
        body: JSON.stringify({
          message: promptText,
          courseId,
          conversationId,
          mode,
          stream: true,
        }),
      });

      if (!resp.ok) {
        const errBody = await resp.json().catch(() => null);
        throw new Error(errBody?.error?.message ?? `AI request failed (${resp.status})`);
      }

      const contentType = resp.headers.get('content-type') ?? '';
      if (contentType.includes('application/json')) {
        const body = await resp.json();
        const data = body.data;
        setMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = {
            id: data.messageId,
            role: 'assistant',
            content: data.answer,
            citations: data.citations,
            isMock: data.isMock,
            modelName: data.modelName,
            promptVersion: data.promptVersion,
            refused: data.refused,
          };
          return next;
        });
        return;
      }

      const reader = resp.body?.getReader();
      if (!reader) throw new Error('Streaming not supported');
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const evt of events) {
          const line = evt.trim();
          if (!line.startsWith('data:')) continue;
          const payload = JSON.parse(line.slice(5).trim());
          if (payload.type === 'delta') {
            setMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              next[next.length - 1] = { ...last, content: last.content + payload.text };
              return next;
            });
          } else if (payload.type === 'done') {
            setConversationId(payload.conversationId);
            setMessages((prev) => {
              const next = [...prev];
              const last = next[next.length - 1];
              next[next.length - 1] = {
                ...last,
                id: payload.messageId,
                citations: payload.citations,
                isMock: payload.isMock,
                modelName: payload.modelName,
                promptVersion: payload.promptVersion,
              };
              return next;
            });
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof Error && err.name === 'AbortError') {
        setMessages((prev) => {
          const next = [...prev];
          const last = next[next.length - 1];
          next[next.length - 1] = { ...last, content: `${last.content}\n\n[Generation stopped]` };
          return next;
        });
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'AI service unavailable');
        setMessages((prev) => prev.slice(0, -1));
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }

  async function triggerAgentStudyPlan() {
    setAgentBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ planSummary: string; approval: ApprovalItem }>(
        '/ai/agent/study-plan',
        {
          method: 'POST',
          body: JSON.stringify({
            goal: courseTitle ? `Complete ${courseTitle}` : 'Stay on track with active courses',
            courseId,
          }),
        }
      );
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `**Study Plan Agent Proposal:** ${res.planSummary}`,
          isMock: true,
        },
      ]);
      await queryClient.invalidateQueries({ queryKey: ['ai-approvals'] });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Agent workflow failed');
    } finally {
      setAgentBusy(false);
    }
  }

  async function decideApproval(approvalId: string, decision: 'APPROVED' | 'REJECTED') {
    try {
      await apiFetch(`/ai/agent/approvals/${approvalId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision }),
      });
      await queryClient.invalidateQueries({ queryKey: ['ai-approvals'] });
      await queryClient.invalidateQueries({ queryKey: ['learner-dashboard'] });
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to record approval decision');
    }
  }

  async function sendFeedback(messageId: string, rating: 1 | -1) {
    try {
      await apiFetch(`/ai/messages/${messageId}/feedback`, {
        method: 'POST',
        body: JSON.stringify({ rating }),
      });
    } catch {
      // ignore non-critical feedback error
    }
  }

  const pendingApprovals = (approvalsQuery.data ?? []).filter((a) => a.status === 'PENDING');

  return (
    <aside
      aria-label="EduSphere AI Learning Assistant"
      className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-900 px-4 py-3.5 text-white">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600">
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          <div>
            <p className="text-sm font-semibold">EduSphere AI Assistant</p>
            <p className="text-[11px] text-slate-300">
              {courseTitle ? `Scoped: ${courseTitle}` : 'Authorized RAG & Study Agent'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close AI assistant"
          className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Quick Action Chips */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-100 bg-slate-50 px-4 py-2.5">
        <button
          type="button"
          onClick={() => sendPrompt('Summarize key concepts from my active course', 'summarize')}
          className="rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
        >
          Summarize Lesson
        </button>
        <button
          type="button"
          onClick={() => sendPrompt('Generate practice questions for my current module', 'practice')}
          className="rounded-full border border-indigo-200 bg-white px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50"
        >
          Practice Questions
        </button>
        <button
          type="button"
          onClick={triggerAgentStudyPlan}
          disabled={agentBusy}
          className="rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 hover:bg-teal-100 disabled:opacity-60"
        >
          {agentBusy ? 'Planning...' : 'Propose Study Reminder (Agent)'}
        </button>
      </div>

      {/* Pending Human Approvals */}
      {pendingApprovals.length > 0 && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
            Human Approval Required ({pendingApprovals.length})
          </p>
          {pendingApprovals.slice(0, 2).map((apr) => (
            <div key={apr.id} className="mt-2 rounded-lg border border-amber-200 bg-white p-2.5 text-xs">
              <p className="font-semibold text-slate-900">{apr.proposedActionJson.title}</p>
              <p className="mt-0.5 text-slate-500">
                Tool: <code>{apr.toolName}</code> • Scheduled:{' '}
                {new Date(apr.proposedActionJson.scheduledFor).toLocaleString()}
              </p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  onClick={() => decideApproval(apr.id, 'APPROVED')}
                  className="inline-flex items-center gap-1 rounded-md bg-teal-600 px-2.5 py-1 font-medium text-white hover:bg-teal-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" /> Approve
                </button>
                <button
                  type="button"
                  onClick={() => decideApproval(apr.id, 'REJECTED')}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50"
                >
                  <XCircle className="h-3.5 w-3.5" /> Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                m.role === 'user'
                  ? 'bg-indigo-600 text-white'
                  : m.refused
                    ? 'border border-rose-200 bg-rose-50 text-rose-900'
                    : 'border border-slate-200 bg-slate-50 text-slate-800'
              }`}
            >
              {m.role === 'assistant' && (
                <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                  <Bot className="h-3.5 w-3.5 text-indigo-600" />
                  <span>{m.isMock ? 'Deterministic Mock AI' : m.modelName ?? 'EduSphere AI'}</span>
                  {m.promptVersion && <span>• {m.promptVersion}</span>}
                </div>
              )}
              <div className="whitespace-pre-wrap">{m.content || '...'}</div>

              {m.citations && m.citations.length > 0 && (
                <div className="mt-2.5 space-y-1 border-t border-slate-200 pt-2">
                  <p className="text-[11px] font-semibold text-slate-500">Authorized Sources:</p>
                  {m.citations.slice(0, 2).map((c) => (
                    <div key={c.documentId} className="rounded bg-white px-2 py-1 text-[11px] text-slate-600">
                      <span className="font-semibold text-indigo-700">{c.courseTitle}</span> — {c.title}
                    </div>
                  ))}
                </div>
              )}

              {m.id && m.role === 'assistant' && (
                <div className="mt-2 flex items-center gap-2 text-slate-400">
                  <button
                    type="button"
                    aria-label="Helpful response"
                    onClick={() => sendFeedback(m.id!, 1)}
                    className="hover:text-teal-600"
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label="Unhelpful response"
                    onClick={() => sendFeedback(m.id!, -1)}
                    className="hover:text-rose-600"
                  >
                    <ThumbsDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
          </div>
        ))}
        {errorMsg && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
            {errorMsg}
          </div>
        )}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt(input);
        }}
        className="border-t border-slate-200 bg-white p-3"
      >
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about lessons, study plan, concepts..."
            className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
          {streaming ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              aria-label="Stop generating"
              className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700"
            >
              <Square className="h-3.5 w-3.5" /> Stop
            </button>
          ) : (
            <button
              type="submit"
              aria-label="Send message"
              className="inline-flex items-center justify-center rounded-xl bg-indigo-600 p-2.5 text-white hover:bg-indigo-700"
            >
              <Send className="h-4 w-4" />
            </button>
          )}
        </div>
      </form>
    </aside>
  );
}
