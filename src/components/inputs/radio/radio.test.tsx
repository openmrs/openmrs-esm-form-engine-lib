import React, { useState } from 'react';
import { vi, describe, it, expect, beforeEach, afterEach, type Mock } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { type FetchResponse, openmrsFetch, usePatient, useSession } from '@openmrs/esm-framework';
import { mockPatient, mockSessionDataResponse, mockVisit } from '__mocks__';
import { radioButtonFormSchema } from '__mocks__/forms';
import { useTranslation } from 'react-i18next';
import { useFormProviderContext } from 'src/provider/form-provider';
import { ObsAdapter } from 'src/adapters/obs-adapter';
import Radio from './radio.component';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockUseSession = vi.mocked(useSession);
const mockUsePatient = vi.mocked(usePatient);

vi.mock('../../../api', async () => {
  const originalModule = (await vi.importActual('../../../api')) as object;

  return {
    ...originalModule,
    getPreviousEncounter: vi.fn().mockImplementation(() => Promise.resolve(null)),
  };
});

vi.mock('src/provider/form-provider', () => ({
  useFormProviderContext: vi.fn(),
}));

const mockUseFormProviderContext = useFormProviderContext as Mock;

const addTestValues = {
  field: {
    label: 'Visit type',
    type: 'obs',
    required: false,
    id: 'visitType',
    questionOptions: {
      rendering: 'radio',
      concept: '164181AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      conceptMappings: [
        {
          relationship: 'SAME-AS',
          type: 'CIEL',
          value: '164181',
        },
      ],
      answers: [
        {
          concept: '164180AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          label: 'New visit',
        },
        {
          concept: '160530AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          label: 'Return visit type',
        },
        {
          concept: '5622AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
          label: 'Other',
        },
      ],
    },
    validators: [
      {
        type: 'form_field',
      },
      {
        type: 'default_value',
      },
    ],
    meta: {
      submission: null,
      concept: {
        uuid: '164181AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        display: 'Visit type',
        conceptClass: {
          uuid: '8d491e50-c2cc-11de-8d13-0010c6dffd0f',
          display: 'Question',
        },
        answers: [
          {
            uuid: '164180AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
            display: 'New visit',
          },
          {
            uuid: '160530AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
            display: 'Return visit type',
          },
          {
            uuid: '5622AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
            display: 'Other',
          },
        ],
        conceptMappings: [
          {
            conceptReferenceTerm: {
              conceptSource: {
                name: 'CIEL',
              },
              code: '164181',
            },
          },
        ],
      },
    },
    isHidden: false,
    isRequired: false,
    isDisabled: false,
  },
  value: null,
  errors: null,
  warnings: undefined,
  setFieldValue: null,
};

const renderForm = async (props) => {
  await act(() => render(<Radio {...props} />));
};

let formProcessor;

const mockProviderValues = {
  layoutType: 'small-desktop',
  sessionMode: 'enter',
  workspaceLayout: 'minimized',
  formFieldAdapters: {},
  patient: mockPatient,
  methods: undefined,
  formJson: radioButtonFormSchema as any,
  visit: mockVisit,
  sessionDate: new Date(),
  location: mockVisit.location,
  currentProvider: mockVisit.encounters[0]?.encounterProvider,
  processor: formProcessor,
};

describe('Radio Component', () => {
  beforeEach(() => {
    formProcessor = {
      getInitialValues: vi.fn(),
    };
    mockOpenmrsFetch.mockResolvedValue({
      data: { results: [{ ...radioButtonFormSchema }] },
    } as unknown as FetchResponse);

    mockUseSession.mockReturnValue(mockSessionDataResponse.data);

    mockUsePatient.mockReturnValue({
      isLoading: false,
      patient: mockPatient,
      patientUuid: mockPatient.id,
      error: null,
    });
  });

  it('renders correctly', async () => {
    mockUseFormProviderContext.mockReturnValue({
      ...mockProviderValues,
    });

    await renderForm(addTestValues);
    expect(screen.getByText('Visit type')).toBeInTheDocument();
    expect(screen.getByLabelText('New visit')).toBeInTheDocument();
    expect(screen.getByLabelText('Return visit type')).toBeInTheDocument();
    expect(screen.getByLabelText('Other')).toBeInTheDocument();

    const radioButtons = screen.getAllByRole('radio');
    expect(radioButtons).toHaveLength(3);
  });

  it('renders correctly on view mode', async () => {
    mockUseFormProviderContext.mockReturnValue({
      ...mockProviderValues,
      sessionMode: 'view',
    });

    await renderForm(addTestValues);
    expect(screen.getByRole('button', { name: /visit type/i })).toBeInTheDocument();
    const visitTypeElements = screen.getAllByText('Visit type');
    expect(visitTypeElements.length).toBeGreaterThan(0);
  });

  it('renders radio buttons as disabled when the field is disabled', async () => {
    mockUseFormProviderContext.mockReturnValue({
      ...mockProviderValues,
    });

    await renderForm({ ...addTestValues, field: { ...addTestValues.field, isDisabled: true } });
    expect(screen.getByText('Visit type')).toBeInTheDocument();

    const radioButtons = screen.getAllByRole('radio');
    expect(radioButtons).toHaveLength(3);
    radioButtons.forEach((radio) => {
      expect(radio).toBeDisabled();
    });
    expect(screen.getByLabelText('New visit')).toBeDisabled();
    expect(screen.getByLabelText('Return visit type')).toBeDisabled();
    expect(screen.getByLabelText('Other')).toBeDisabled();
  });

  describe('with translated answer labels', () => {
    // What the form's translations resolve to once loaded into i18next
    const french = {
      'Visit type': 'Type de visite',
      'New visit': 'Nouvelle visite',
      'Return visit type': 'Visite de retour',
    };

    beforeEach(() => {
      vi.spyOn(useTranslation(), 't').mockImplementation(((key: string) => french[key] ?? key) as any);
    });

    afterEach(() => {
      vi.restoreAllMocks();
    });

    it.each(['view', 'embedded-view'])('shows the selected answer translated in %s mode', async (sessionMode) => {
      mockUseFormProviderContext.mockReturnValue({
        ...mockProviderValues,
        sessionMode,
        formFieldAdapters: { obs: ObsAdapter },
      });

      await renderForm({ ...addTestValues, value: '160530AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' });

      expect(screen.getByText('Visite de retour')).toBeInTheDocument();
      expect(screen.queryByText('Return visit type')).not.toBeInTheDocument();
    });

    it('shows the answer with the same text in view mode as in data entry', async () => {
      mockUseFormProviderContext.mockReturnValue({ ...mockProviderValues });
      await renderForm(addTestValues);
      expect(screen.getByLabelText('Nouvelle visite')).toBeInTheDocument();
    });
  });

  describe('selection', () => {
    const StatefulRadio = ({ onValueChange }: { onValueChange: (value: unknown) => void }) => {
      const [value, setValue] = useState(null);
      return (
        <Radio
          field={addTestValues.field as any}
          value={value}
          errors={[]}
          warnings={[]}
          setFieldValue={(newValue) => {
            onValueChange(newValue);
            setValue(newValue);
          }}
        />
      );
    };

    beforeEach(() => {
      mockUseFormProviderContext.mockReturnValue({ ...mockProviderValues });
    });

    it('switches the selected option on subsequent clicks', async () => {
      const user = userEvent.setup();
      const onValueChange = vi.fn();
      render(<StatefulRadio onValueChange={onValueChange} />);

      const newVisit = screen.getByLabelText('New visit');
      const returnVisit = screen.getByLabelText('Return visit type');
      const other = screen.getByLabelText('Other');

      await user.click(newVisit);
      expect(newVisit).toBeChecked();

      await user.click(returnVisit);
      expect(returnVisit).toBeChecked();
      expect(newVisit).not.toBeChecked();

      await user.click(other);
      expect(other).toBeChecked();
      expect(returnVisit).not.toBeChecked();

      expect(onValueChange.mock.calls.map(([v]) => v)).toEqual([
        '164180AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        '160530AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
        '5622AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
      ]);
    });

    it('clears the selection when the selected option is clicked again', async () => {
      const user = userEvent.setup();
      const onValueChange = vi.fn();
      render(<StatefulRadio onValueChange={onValueChange} />);

      const newVisit = screen.getByLabelText('New visit');
      await user.click(newVisit);
      await user.click(newVisit);

      expect(newVisit).not.toBeChecked();
      expect(screen.getAllByRole('radio').some((radio) => (radio as HTMLInputElement).checked)).toBe(false);
      expect(onValueChange).toHaveBeenLastCalledWith(null);
    });
  });
});
