import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import ReadingModal from './ReadingModal.jsx';
import { api } from './api.js';

vi.mock('./api.js', () => ({ api: vi.fn().mockResolvedValue({}) }));

function setup() {
  const onSaved = vi.fn();
  render(<ReadingModal initial={{ date: '2025-10-15', slot: 'morning' }} onClose={() => {}} onSaved={onSaved} />);
  const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Add reading' }));
  const type = (v) => fireEvent.change(screen.getByLabelText(/glucose/i), { target: { value: v } });
  return { onSaved, submit, type };
}

describe('ReadingModal validation', () => {
  it('requires a value', () => {
    const { submit } = setup();
    submit();
    expect(screen.getByRole('alert').textContent).toBe('Please enter a glucose value.');
  });

  it.each(['39', '601', '99.5', 'abc'])('rejects %s', (v) => {
    const { submit, type } = setup();
    type(v);
    submit();
    expect(screen.getByRole('alert').textContent).toBe('Value must be between 40 and 600 mg/dl.');
  });

  it('rejects a future date', () => {
    const { submit, type } = setup();
    type('120');
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2999-01-01' } });
    submit();
    expect(screen.getByRole('alert').textContent).toBe('Date cannot be in the future.');
  });

  it('saves a valid reading', async () => {
    const { onSaved, submit, type } = setup();
    type('112');
    submit();
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('2025-10-15', false));
    expect(api).toHaveBeenCalledWith('/readings', expect.objectContaining({ method: 'POST', body: expect.objectContaining({ value: 112 }) }));
  });

  it('shows an error returned by the server', async () => {
    api.mockRejectedValueOnce(new Error('You already have a Morning (fasting) reading for this date.'));
    const { submit, type } = setup();
    type('112');
    submit();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/already have/));
  });
});
