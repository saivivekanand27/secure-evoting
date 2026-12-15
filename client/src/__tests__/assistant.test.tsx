import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HelpAssistant } from '@/components/ui/HelpAssistant';

describe('HelpAssistant', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens accessibly, traps focus, and restores focus after Escape', async () => {
    const user = userEvent.setup();
    render(<HelpAssistant />);
    const trigger = screen.getByRole('button', { name: 'Help assistant' });
    await user.click(trigger);

    expect(screen.getByRole('dialog', { name: 'Help assistant' })).toBeInTheDocument();
    expect(screen.getByLabelText('Message the help assistant')).toHaveFocus();

    const close = screen.getByRole('button', { name: 'Close help assistant' });
    close.focus();
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(screen.getByLabelText('Message the help assistant')).toHaveFocus();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Help assistant' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('sends only the typed message and random session ID without cookies', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          reply: 'A receipt is stored on this device.',
          suggestions: ['Can the server recover my receipt?'],
          provider: 'local-faq',
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<HelpAssistant />);
    await user.click(screen.getByRole('button', { name: 'Help assistant' }));
    await user.type(screen.getByLabelText('Message the help assistant'), 'Where is my receipt?');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    expect(await screen.findByText('A receipt is stored on this device.')).toBeInTheDocument();
    expect(screen.getByText('Answering with: Local FAQ')).toBeInTheDocument();
    expect(screen.getByText('Do not share your receipt code, OTP or personal details.')).toBeInTheDocument();
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/assistant/message');
    expect(options.credentials).toBe('omit');
    expect(options.cache).toBe('no-store');
    expect(Object.keys(JSON.parse(options.body as string)).sort()).toEqual(['message', 'sessionId']);
    expect(JSON.parse(options.body as string).message).toBe('Where is my receipt?');
    expect(JSON.parse(options.body as string).sessionId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
    expect(await screen.findByRole('button', { name: 'Can the server recover my receipt?' })).toBeInTheDocument();
  });

  it('shows an accessible error when the request fails', async () => {
    const user = userEvent.setup();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network failed')));
    render(<HelpAssistant />);
    await user.click(screen.getByRole('button', { name: 'Help assistant' }));
    await user.type(screen.getByLabelText('Message the help assistant'), 'What if I lose a receipt?');
    await user.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'The help assistant is temporarily unavailable. Please try again.',
      );
    });
  });
});
