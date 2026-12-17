import React, { useState } from 'react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type Attachment, type FormField } from 'src/types';
import { useFormProviderContext } from 'src/provider/form-provider';
import File from './file.component';

vi.mock('src/provider/form-provider', () => ({
  useFormProviderContext: vi.fn(),
}));

const mockUseFormProviderContext = useFormProviderContext as Mock;

const field = {
  id: 'scan',
  label: 'Scan',
  type: 'obs',
  questionOptions: { rendering: 'file', allowMultiple: true },
  meta: {},
} as unknown as FormField;

const savedFile = (uuid: string, fileName: string) =>
  ({ uuid, fileName, fileType: 'image', base64Content: `/${uuid}/bytes` } as unknown as Attachment);

// The remove buttons are the only icon-only buttons (the "Add file" button has text).
const getRemoveButtons = () => screen.getAllByRole('button', { name: 'Remove file' });

const FileInput = File as React.ComponentType<any>;

function renderWithState(initialValue: Array<Attachment>) {
  const latest = { value: initialValue };
  function Harness() {
    const [value, setValue] = useState(initialValue);
    return (
      <FileInput
        field={field}
        value={value}
        setFieldValue={(next: Array<Attachment>) => {
          latest.value = next;
          setValue(next);
        }}
      />
    );
  }
  render(<Harness />);
  return latest;
}

describe('File input in edit mode', () => {
  beforeEach(() => {
    mockUseFormProviderContext.mockReturnValue({ sessionMode: 'edit' });
  });

  it('displays a saved attachment supplied as the edit-mode initial value', () => {
    renderWithState([savedFile('uuid-a', 'a.png')]);

    expect(screen.getByAltText('a.png')).toBeInTheDocument();
  });

  it('voids a saved file when its remove button is clicked', async () => {
    const user = userEvent.setup();
    const latest = renderWithState([savedFile('uuid-a', 'a.png'), savedFile('uuid-b', 'b.png')]);

    await user.click(getRemoveButtons()[0]);

    expect(latest.value.find((file) => file.uuid === 'uuid-a')?.voided).toBe(true);
    expect(latest.value.find((file) => file.uuid === 'uuid-b')?.voided).toBeFalsy();
    expect(screen.queryByAltText('a.png')).not.toBeInTheDocument();
    expect(screen.getByAltText('b.png')).toBeInTheDocument();
  });

  it('can remove the remaining saved file after another one was already removed', async () => {
    const user = userEvent.setup();
    const latest = renderWithState([savedFile('uuid-a', 'a.png'), savedFile('uuid-b', 'b.png')]);

    await user.click(getRemoveButtons()[0]);
    await user.click(getRemoveButtons()[0]);

    expect(latest.value.every((file) => file.voided)).toBe(true);
    expect(screen.queryByAltText('b.png')).not.toBeInTheDocument();
  });

  it('removes an unsaved file from the value array', async () => {
    const user = userEvent.setup();
    const unsavedFile = {
      fileName: 'new.png',
      fileType: 'image',
      base64Content: 'data:image/png;base64,abc',
    } as Attachment;
    const latest = renderWithState([unsavedFile]);

    await user.click(getRemoveButtons()[0]);

    expect(latest.value).toEqual([]);
    expect(screen.queryByAltText('new.png')).not.toBeInTheDocument();
  });
});
