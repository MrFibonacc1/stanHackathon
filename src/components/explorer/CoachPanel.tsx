'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CoachMessage } from '@/lib/api-client';
import type { GraphNode, PersonId } from '@/lib/types';
import type { ExplorerSource } from './dev-fixture';
import { IconClose, IconCoach, IconSend } from './icons';
import { errText } from './meta';

interface Props {
  source: ExplorerSource;
  viewerId: PersonId | null;
  /** null while unknown; false = the server has no AI key, answers come from rules. */
  aiEnabled: boolean | null;
  nodes: GraphNode[];
  onPick: (id: PersonId, name?: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface Turn extends CoachMessage { source?: 'ai' | 'template'; failed?: boolean }

const STARTERS = ['Who should I reach out to first?', 'Where is my web thin?', 'Who are my best bridges?'];
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Turn names of people who are in the web into buttons that select them. */
function linkNames(text: string, people: { id: string; name: string }[], onPick: Props['onPick']): ReactNode {
  const found = people.filter((p) => text.includes(p.name)).sort((a, b) => b.name.length - a.name.length).slice(0, 40);
  if (found.length === 0) return text;
  const byName = new Map(found.map((p) => [p.name, p]));
  const re = new RegExp(`(${found.map((p) => escapeRe(p.name)).join('|')})`, 'g');
  return text.split(re).map((part, i) => {
    const p = byName.get(part);
    return p ? (
      <button key={i} type="button" className="wx-link wx-name" onClick={() => onPick(p.id, p.name)} title={`Show ${p.name} in the web`}>
        {part}
      </button>
    ) : (
      part
    );
  });
}

export function Coach({ source, viewerId, aiEnabled, nodes, onPick, open, onOpenChange: setOpen }: Props) {
  const [chat, setChat] = useState<{ viewer: string | null; turns: Turn[]; suggestions: string[] }>({ viewer: null, turns: [], suggestions: STARTERS });
  const [busy, setBusy] = useState(false);
  const [input, setInput] = useState('');
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const reqId = useRef(0);

  // A different viewer is a different conversation.
  const turns = chat.viewer === viewerId ? chat.turns : [];
  const suggestions = chat.viewer === viewerId ? chat.suggestions : STARTERS;

  const people = useMemo(
    () => nodes.filter((n) => n.kind === 'person' && n.hop !== 0 && n.label.trim().length >= 4 && n.label.includes(' ')).map((n) => ({ id: n.id, name: n.label })),
    [nodes],
  );

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, busy, open]);

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || !viewerId || busy) return;
    const history: CoachMessage[] = turns.filter((t) => !t.failed).map(({ role, content }) => ({ role, content }));
    const next: Turn[] = [...turns, { role: 'user', content: q }];
    setChat({ viewer: viewerId, turns: next, suggestions: [] });
    setInput('');
    setBusy(true);
    const id = ++reqId.current;
    try {
      const res = await source.coach({ viewer: viewerId, question: q, history: history.slice(-12) });
      if (id !== reqId.current) return;
      setChat({ viewer: viewerId, turns: [...next, { role: 'assistant', content: res.text || 'I have nothing to add on that yet.', source: res.source }], suggestions: (res.suggestions ?? []).slice(0, 3) });
    } catch (e) {
      if (id !== reqId.current) return;
      setChat({ viewer: viewerId, turns: [...next, { role: 'assistant', content: `The coach could not answer: ${errText(e)}`, failed: true }], suggestions: [q, ...STARTERS.filter((s) => s !== q)].slice(0, 3) });
    } finally {
      if (id === reqId.current) setBusy(false);
    }
  };

  // On phones the chat covers the person sheet, so step aside once a name is picked.
  const pick: Props['onPick'] = (id, name) => {
    onPick(id, name);
    if (window.matchMedia('(max-width: 900px)').matches) setOpen(false);
  };

  const basic = aiEnabled === false;
  if (!open) {
    return (
      <button type="button" className="wx-coach-fab wx-glass" onClick={() => setOpen(true)} aria-label="Open the coach" title="Ask the coach about your web">
        <IconCoach /> <span>Coach</span>
      </button>
    );
  }
  return (
    <section
      className="wx-coach wx-glass"
      aria-label="Coach"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault(); // keep the current selection in the web
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <header>
        <IconCoach />
        <h2>Coach</h2>
        <span className="wx-badge" data-tone={basic ? 'basic' : aiEnabled ? 'ai' : undefined} title={basic ? 'No AI key on the server. Answers are built from your gaps and outreach queue by rules.' : 'Answers are written by AI from a summary of your web.'}>
          {basic ? 'Basic mode' : aiEnabled ? 'AI' : '…'}
        </span>
        <button type="button" className="wx-icon-btn" onClick={() => setOpen(false)} aria-label="Close the coach" title="Close (Esc)">
          <IconClose />
        </button>
      </header>
      <div className="wx-coach-log" ref={scrollRef} aria-live="polite">
        {turns.length === 0 && (
          <p className="wx-coach-hello">
            Ask anything about your web: who to reach, where it is thin, how to word an intro.
            {basic && ' Running in basic mode: answers come from rules over your own data, not from AI.'}
          </p>
        )}
        {turns.map((t, i) => (
          <div key={i} className="wx-turn" data-role={t.role} data-failed={t.failed || undefined}>
            <p>{t.role === 'assistant' && !t.failed ? linkNames(t.content, people, pick) : t.content}</p>
            {t.role === 'assistant' && t.source === 'template' && <span className="wx-turn-src">basic answer, no AI</span>}
          </div>
        ))}
        {busy && (
          <div className="wx-turn wx-turn-busy" data-role="assistant" role="status" aria-label="Thinking">
            <i /><i /><i />
          </div>
        )}
      </div>
      {!busy && suggestions.length > 0 && (
        <div className="wx-coach-chips">
          {suggestions.map((s) => (
            <button key={s} type="button" className="wx-chip" onClick={() => ask(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        className="wx-coach-form"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(input);
        }}
      >
        <input ref={inputRef} type="text" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask about your web" aria-label="Ask the coach" maxLength={400} autoComplete="off" />
        <button type="submit" className="wx-icon-btn" disabled={busy || !input.trim() || !viewerId} aria-label="Send">
          <IconSend />
        </button>
      </form>
    </section>
  );
}
