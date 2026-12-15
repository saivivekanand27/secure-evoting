import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { sendAssistantMessage, type AssistantProviderName } from '@/services/assistant';

interface ChatMessage {
  role: 'assistant' | 'user';
  content: string;
}

function createSessionId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x40;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function providerLabel(provider: AssistantProviderName): string {
  return provider === 'dialogflow' ? 'Dialogflow' : 'Local FAQ';
}

export function HelpAssistant() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: 'assistant', content: 'Ask a question about using SecureVote. I can explain the implemented flows and limitations.' },
  ]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [provider, setProvider] = useState<AssistantProviderName | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const sessionIdRef = useRef<string | null>(null);

  if (!sessionIdRef.current) sessionIdRef.current = createSessionId();

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    inputRef.current?.focus();

    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !panelRef.current) return;
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(
        'button:not(:disabled), textarea:not(:disabled)',
      ));
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && (document.activeElement === first || !panelRef.current.contains(document.activeElement))) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !panelRef.current.contains(document.activeElement))) {
        event.preventDefault();
        first.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus();
    };
  }, [open]);

  async function submitMessage(message: string) {
    const content = message.trim();
    if (!content || loading || content.length > 500) return;
    setMessages((current) => [...current, { role: 'user', content }]);
    setDraft('');
    setError(null);
    setSuggestions([]);
    setLoading(true);
    try {
      const answer = await sendAssistantMessage(content, sessionIdRef.current!);
      setMessages((current) => [...current, { role: 'assistant', content: answer.reply }]);
      setSuggestions(answer.suggestions);
      setProvider(answer.provider);
    } catch {
      setError('The help assistant is temporarily unavailable. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitMessage(draft);
  }

  function onInputKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void submitMessage(draft);
    }
  }

  return (
    <>
      {open && (
        <section
          ref={panelRef}
          id="help-assistant-panel"
          aria-label="Help assistant"
          aria-modal="true"
          className="fixed bottom-20 right-4 z-50 flex max-h-[min(70vh,600px)] w-[calc(100vw-2rem)] max-w-sm flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl"
          role="dialog"
        >
          <header className="flex items-center justify-between bg-primary-800 px-4 py-3 text-white">
            <div>
              <h2 className="font-semibold">Help assistant</h2>
              {provider && <p className="text-xs text-primary-100">Answering with: {providerLabel(provider)}</p>}
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded p-2 text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white motion-reduce:transition-none"
              aria-label="Close help assistant"
            >
              <span aria-hidden="true">×</span>
            </button>
          </header>

          <div
            className="min-h-32 flex-1 space-y-3 overflow-y-auto p-4"
            role="log"
            aria-live="polite"
            aria-relevant="additions text"
            aria-label="Assistant conversation"
          >
            {messages.map((message, index) => (
              <p
                key={`${message.role}-${index}`}
                className={`max-w-[90%] break-words whitespace-pre-wrap rounded-lg px-3 py-2 text-sm ${
                  message.role === 'user' ? 'ml-auto bg-primary-50 text-slate-800' : 'bg-slate-100 text-slate-800'
                }`}
              >
                {message.content}
              </p>
            ))}
            {loading && <p role="status" className="text-sm text-slate-500">Assistant is thinking…</p>}
            {error && <p role="alert" className="text-sm text-danger-700">{error}</p>}
          </div>

          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-2 px-4 pb-3" aria-label="Suggested questions">
              {suggestions.map((suggestion) => (
                <button
                  type="button"
                  key={suggestion}
                  disabled={loading}
                  onClick={() => void submitMessage(suggestion)}
                  className="rounded-full border border-primary-200 px-3 py-1 text-left text-xs text-primary-800 hover:bg-primary-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-600 disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          )}

          <p className="px-4 pb-2 text-xs text-slate-500">Do not share your receipt code, OTP or personal details.</p>
          <form onSubmit={onSubmit} className="flex items-end gap-2 border-t border-slate-200 p-3">
            <label className="sr-only" htmlFor="assistant-message">Message the help assistant</label>
            <textarea
              ref={inputRef}
              id="assistant-message"
              value={draft}
              maxLength={500}
              rows={2}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onInputKeyDown}
              placeholder="Ask a question..."
              className="min-h-11 flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200"
            />
            <button
              type="submit"
              disabled={loading || !draft.trim()}
              className="rounded-lg bg-primary-700 px-3 py-2 text-sm font-medium text-white hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Send
            </button>
          </form>
        </section>
      )}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((current) => !current)}
        aria-expanded={open}
        aria-controls="help-assistant-panel"
        aria-label="Help assistant"
        className="fixed bottom-4 right-4 z-50 rounded-full bg-primary-700 px-5 py-3 font-semibold text-white shadow-lg hover:bg-primary-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 motion-reduce:transition-none"
      >
        Help assistant
      </button>
    </>
  );
}
