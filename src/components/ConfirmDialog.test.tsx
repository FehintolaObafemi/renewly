import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from './ConfirmDialog';

function renderDialog(open = true) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const view = render(
    <ConfirmDialog
      open={open}
      title="Delete Netflix?"
      confirmLabel="Delete"
      onConfirm={onConfirm}
      onCancel={onCancel}
    >
      This cannot be undone.
    </ConfirmDialog>,
  );
  return { onConfirm, onCancel, ...view };
}

/** A page with a button that opens the dialog, as the app uses it. */
function Harness() {
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState('none');
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Delete Netflix
      </button>
      <p>Answer: {answer}</p>
      <ConfirmDialog
        open={open}
        title="Delete Netflix?"
        confirmLabel="Delete"
        onConfirm={() => {
          setAnswer('confirmed');
          setOpen(false);
        }}
        onCancel={() => {
          setAnswer('cancelled');
          setOpen(false);
        }}
      >
        This cannot be undone.
      </ConfirmDialog>
    </>
  );
}

describe('ConfirmDialog', () => {
  it('shows nothing while it is closed', () => {
    renderDialog(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('opens as a modal dialog named by its question and described by its explanation', () => {
    renderDialog();
    const dialog = screen.getByRole('dialog', { name: 'Delete Netflix?' });

    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveAccessibleDescription('This cannot be undone.');
  });

  it('starts with the keyboard focus on Cancel, the safe answer', () => {
    renderDialog();
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });

  it('confirms only when the confirm button is pressed', async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel } = renderDialog();

    await user.click(screen.getByRole('button', { name: 'Delete' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('cancels from the Cancel button', async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel } = renderDialog();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('cancels when Enter is pressed straight away, because Cancel has the focus', async () => {
    const user = userEvent.setup();
    const { onConfirm, onCancel } = renderDialog();

    await user.keyboard('{Enter}');

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('cancels on Escape, which the browser reports as a "cancel" event', () => {
    const { onConfirm, onCancel } = renderDialog();

    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('cancels on a click outside the dialog, but not on a click inside it', async () => {
    const user = userEvent.setup();
    const { onCancel } = renderDialog();

    await user.click(screen.getByText('This cannot be undone.'));
    await user.click(screen.getByRole('heading', { name: 'Delete Netflix?' }));
    expect(onCancel).not.toHaveBeenCalled();

    // The backdrop belongs to the dialog element itself.
    await user.click(screen.getByRole('dialog'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['Cancel', 'cancelled'],
    ['Delete', 'confirmed'],
  ])(
    'closes after %s and gives the focus back to the button that opened it',
    async (button, answer) => {
      const user = userEvent.setup();
      render(<Harness />);
      const opener = screen.getByRole('button', { name: 'Delete Netflix' });

      await user.click(opener);
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(opener).not.toHaveFocus();

      await user.click(screen.getByRole('button', { name: button }));

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(screen.getByText(`Answer: ${answer}`)).toBeInTheDocument();
      expect(opener).toHaveFocus();
    },
  );

  it('can be opened again after it was closed', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: 'Delete Netflix' }));
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await user.click(screen.getByRole('button', { name: 'Delete Netflix' }));

    expect(screen.getByRole('dialog', { name: 'Delete Netflix?' })).toHaveAttribute('open');
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
  });
});
