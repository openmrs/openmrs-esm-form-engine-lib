import React from 'react';
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type OpenmrsResource } from '@openmrs/esm-framework';
import { type DataSource, type FormField } from '../../../types';
import { buildField, renderWithFormContext } from '../../../test-support';
import { useFormProviderContext } from '../../../provider/form-provider';
import * as registry from '../../../registry/registry';
import UiSelectExtended, { findItemsMatchingText } from './ui-select-extended.component';

// These tests drive the input with fireEvent rather than userEvent. userEvent awaits a
// setTimeout inside testing-library's async wrapper that only advances under jest's fake
// timers, so it never resolves while vitest's fake timers are installed.

const fetchData = vi.fn<DataSource<OpenmrsResource>['fetchData']>();
const datasource: DataSource<OpenmrsResource> = {
  fetchData,
  fetchSingleItem: vi.fn(),
  toUuidAndDisplay: (item) => item,
};

const setFieldValueSpy = vi.fn();

function Connected({ field }: { field: FormField }) {
  const { methods } = useFormProviderContext();

  return (
    <UiSelectExtended
      field={field}
      value={null}
      errors={[]}
      warnings={[]}
      setFieldValue={(value) => {
        setFieldValueSpy(value);
        methods.setValue(field.id, value, { shouldDirty: true });
      }}
    />
  );
}

async function renderSearch(initialValue = '') {
  const field = buildField({
    id: 'provider',
    questionOptions: {
      rendering: 'ui-select-extended',
      isSearchable: true,
      datasource: { name: 'provider', config: { tag: 'initial' } },
    },
  });
  const result = renderWithFormContext(<Connected field={field} />, {
    fields: [field],
    initialValues: { provider: initialValue },
  });
  await act(async () => {});

  return { ...result, field };
}

function type(value: string) {
  fireEvent.change(screen.getByRole('combobox'), { target: { value } });
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  fetchData.mockReset().mockResolvedValue([]);
  setFieldValueSpy.mockReset();
  vi.spyOn(registry, 'getRegisteredDataSource').mockResolvedValue(datasource);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('search request lifetime', () => {
  it('searches once after rapid typing, using the latest term', async () => {
    await renderSearch();

    for (const value of ['m', 'ma', 'mal', 'mala']) {
      type(value);
      await advance(40);
    }
    expect(fetchData).not.toHaveBeenCalled();
    await advance(300);

    expect(fetchData).toHaveBeenCalledExactlyOnceWith('mala', { tag: 'initial' });
  });

  it('cancels a pending search when the query is cleared', async () => {
    await renderSearch();

    type('mal');
    await advance(100);
    type('');
    await advance(300);

    expect(fetchData).not.toHaveBeenCalled();
  });

  it('cancels a pending search when unmounted', async () => {
    const { unmount } = await renderSearch();

    type('mal');
    unmount();
    await advance(300);

    expect(fetchData).not.toHaveBeenCalled();
  });

  it('uses updated configuration when a pending search is replaced', async () => {
    const { rerender, field } = await renderSearch();
    const updatedField = {
      ...field,
      questionOptions: {
        ...field.questionOptions,
        datasource: { name: 'provider', config: { tag: 'updated' } },
      },
    };

    type('mal');
    await advance(100);
    rerender(<Connected field={updatedField} />);
    await advance(300);

    expect(fetchData).toHaveBeenCalledExactlyOnceWith('mal', { tag: 'updated' });
  });

  it('retains the selected item when new search results arrive', async () => {
    vi.mocked(datasource.fetchSingleItem).mockResolvedValue({ uuid: 'selected', display: 'Selected provider' });
    fetchData.mockResolvedValue([{ uuid: 'new', display: 'New provider' }]);
    await renderSearch('selected');

    type('new');
    await advance(300);

    expect(screen.getByText('New provider')).toBeInTheDocument();
    expect(screen.getByText('Selected provider')).toBeInTheDocument();
  });

  it('ignores an older response that arrives after the current search', async () => {
    let resolveOld: (items: OpenmrsResource[]) => void;
    fetchData.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveOld = resolve;
      }),
    );
    fetchData.mockResolvedValueOnce([{ uuid: 'new', display: 'New provider' }]);
    await renderSearch();

    type('old');
    await advance(300);
    type('new');
    await advance(300);
    expect(screen.getByText('New provider')).toBeInTheDocument();
    await act(async () => {
      resolveOld([{ uuid: 'old', display: 'Old provider' }]);
    });

    expect(screen.getByText('New provider')).toBeInTheDocument();
    expect(screen.queryByText('Old provider')).not.toBeInTheDocument();
  });

  it('does not repeat a resolved search when a synonym match is selected', async () => {
    fetchData.mockResolvedValue([{ uuid: 'acet', display: 'Acetaminophen' }]);
    await renderSearch();

    type('para');
    await advance(300);
    fireEvent.click(screen.getByRole('option', { name: 'Acetaminophen' }));
    await advance(350);

    expect(fetchData).toHaveBeenCalledTimes(1);
  });

  it('invalidates an in-flight search when an item is selected', async () => {
    let resolveInFlight: (items: OpenmrsResource[]) => void;
    fetchData.mockResolvedValueOnce([{ uuid: 'malaria', display: 'Malaria' }]);
    fetchData.mockReturnValueOnce(
      new Promise((resolve) => {
        resolveInFlight = resolve;
      }),
    );
    await renderSearch();

    type('ma');
    await advance(300);
    type('malx');
    await advance(300);
    fireEvent.click(screen.getByRole('option', { name: 'Malaria' }));
    await act(async () => {
      resolveInFlight([{ uuid: 'unrelated', display: 'Unrelated result' }]);
    });
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));

    expect(screen.queryByRole('option', { name: 'Unrelated result' })).not.toBeInTheDocument();
    expect(screen.queryByText('Searching...')).not.toBeInTheDocument();
  });

  it('cancels a pending search when an item is selected', async () => {
    fetchData.mockResolvedValue([{ uuid: 'malaria', display: 'Malaria' }]);
    await renderSearch();

    type('ma');
    await advance(300);
    type('malx');
    await advance(100);
    fireEvent.click(screen.getByRole('option', { name: 'Malaria' }));
    await advance(350);

    expect(fetchData).toHaveBeenCalledExactlyOnceWith('ma', { tag: 'initial' });
    expect(screen.getByRole('combobox')).toHaveValue('Malaria');
  });
});

describe('text typed without selecting an item', () => {
  const malaria = { uuid: 'malaria', display: 'Malaria' };
  const measles = { uuid: 'measles', display: 'Measles' };

  function leave() {
    fireEvent.blur(screen.getByRole('combobox'));
  }

  async function selectMalaria() {
    fetchData.mockResolvedValueOnce([malaria]);
    const rendered = await renderSearch();
    type('ma');
    await advance(300);
    fireEvent.click(screen.getByRole('option', { name: 'Malaria' }));
    return rendered;
  }

  it('records the text on the field when it matches no item and nothing is selected', async () => {
    const { field } = await renderSearch();

    type('Conjunctivitis');
    await advance(300);
    leave();

    expect(field.meta.unselectedText).toBe('Conjunctivitis');
    // the value is set again unchanged, so the field is validated and the error shows before the save
    expect(setFieldValueSpy).toHaveBeenLastCalledWith('');
  });

  it('selects the only item whose text was typed in full', async () => {
    fetchData.mockResolvedValue([malaria]);
    const { field } = await renderSearch();

    type('  malaria ');
    await advance(300);
    leave();

    expect(field.meta.unselectedText).toBeUndefined();
    expect(setFieldValueSpy).toHaveBeenLastCalledWith('malaria');
    expect(screen.getByRole('combobox')).toHaveValue('Malaria');
  });

  it('records the text when it is the full text of more than one item', async () => {
    fetchData.mockResolvedValue([malaria, { uuid: 'malaria-2', display: 'malaria' }]);
    const { field } = await renderSearch();

    type('Malaria');
    await advance(300);
    leave();

    expect(field.meta.unselectedText).toBe('Malaria');
    expect(setFieldValueSpy).not.toHaveBeenCalledWith('malaria');
  });

  it('clears the recorded text when an item is selected', async () => {
    fetchData.mockResolvedValue([malaria]);
    const { field } = await renderSearch();

    type('Malx');
    await advance(300);
    leave();
    expect(field.meta.unselectedText).toBe('Malx');

    type('ma');
    await advance(300);
    fireEvent.click(screen.getByRole('option', { name: 'Malaria' }));

    expect(field.meta.unselectedText).toBeUndefined();
    expect(setFieldValueSpy).toHaveBeenLastCalledWith('malaria');
  });

  it('clears the recorded text and the value when the input is emptied', async () => {
    const { field } = await renderSearch();

    type('Conjunctivitis');
    await advance(300);
    leave();
    type('');
    leave();

    expect(field.meta.unselectedText).toBeUndefined();
    expect(setFieldValueSpy).toHaveBeenLastCalledWith(null);
  });

  it('records nothing when the input shows the selected item', async () => {
    const { field } = await selectMalaria();

    leave();

    expect(field.meta.unselectedText).toBeUndefined();
  });

  it('selects another item whose text was typed in full over the selected one', async () => {
    const { field } = await selectMalaria();
    fetchData.mockResolvedValueOnce([measles]);

    type('Measles');
    await advance(300);
    leave();

    expect(field.meta.unselectedText).toBeUndefined();
    expect(setFieldValueSpy).toHaveBeenLastCalledWith('measles');
    expect(screen.getByRole('combobox')).toHaveValue('Measles');
  });

  it('shows the selected item again when the text typed over it matches no item', async () => {
    const { field } = await selectMalaria();
    fetchData.mockResolvedValueOnce([]);

    type('zzqx');
    await advance(300);
    leave();

    expect(screen.getByRole('combobox')).toHaveValue('Malaria');
    expect(field.meta.unselectedText).toBeUndefined();
    expect(setFieldValueSpy).toHaveBeenLastCalledWith('malaria');
  });

  it('records the text until the data source has answered for it, then selects the item it names', async () => {
    const { field } = await selectMalaria();
    let answer: (items: OpenmrsResource[]) => void;
    fetchData.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

    type('Measles');
    await advance(50);
    leave();

    expect(field.meta.unselectedText).toBe('Measles');
    expect(fetchData).toHaveBeenLastCalledWith('Measles', { tag: 'initial' });

    await act(async () => answer([measles]));

    expect(field.meta.unselectedText).toBeUndefined();
    expect(setFieldValueSpy).toHaveBeenLastCalledWith('measles');
    expect(screen.getByRole('combobox')).toHaveValue('Measles');
  });

  it('asks the data source for text that a listed item contains, which is never searched while typing', async () => {
    const { field } = await selectMalaria();
    fetchData.mockResolvedValueOnce([malaria, { uuid: 'mal', display: 'Mal' }]);

    type('Mal');
    await advance(300);
    leave();
    await advance(0);

    expect(fetchData).toHaveBeenLastCalledWith('Mal', { tag: 'initial' });
    expect(field.meta.unselectedText).toBeUndefined();
    expect(setFieldValueSpy).toHaveBeenLastCalledWith('mal');
  });

  it('ignores a late answer once the user is typing in the field again', async () => {
    const { field } = await selectMalaria();
    let answer: (items: OpenmrsResource[]) => void;
    fetchData.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));

    type('Measles');
    await advance(50);
    leave();
    screen.getByRole('combobox').focus();
    type('Measles x');
    await advance(0);

    await act(async () => answer([measles]));

    expect(setFieldValueSpy).not.toHaveBeenCalledWith('measles');
    expect(field.meta.unselectedText).toBe('Measles');
  });
});

describe('findItemsMatchingText', () => {
  const items = [
    { uuid: 'a', display: 'Malaria' },
    { uuid: 'b', code: 'B54', display: 'Unspecified malaria' },
    { uuid: 'c', display: 'Diabetes - type 2' },
  ];

  it.each([
    ['Malaria', ['a']],
    ['  mALARIA ', ['a']],
    ['B54 Unspecified malaria', ['b']],
    ['unspecified   malaria', ['b']],
    ['Mal', []],
    ['type 2', []],
    ['', []],
  ])('"%s" matches %j', (text, uuids) => {
    expect(findItemsMatchingText(items, text).map((item) => item.uuid)).toEqual(uuids);
  });

  it('returns an item once when it is listed twice', () => {
    expect(findItemsMatchingText([items[0], { ...items[0] }], 'Malaria')).toHaveLength(1);
  });
});
