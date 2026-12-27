import React from 'react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { type FetchResponse, openmrsFetch, usePatient, useSession, type Visit } from '@openmrs/esm-framework';
import { mockPatient, mockSessionDataResponse, mockVisit } from '__mocks__';
import { type FormField, type FormSchema } from '../types';
import FormEngine from '../form-engine.component';
import { getConcept, saveEncounter } from '../api';

const mockOpenmrsFetch = vi.mocked(openmrsFetch);
const mockSaveEncounter = vi.mocked(saveEncounter);

vi.mock('../../src/api', async () => {
  const originalModule = (await vi.importActual('../../src/api')) as object;

  return {
    ...originalModule,
    getPreviousEncounter: vi.fn().mockImplementation(() => Promise.resolve(null)),
    getConcept: vi.fn().mockImplementation(() => Promise.resolve(null)),
    saveEncounter: vi.fn(),
  };
});

const heightConcept = '5090AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const scoreConcept = '163515AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const notesConcept = '165095AAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

// 74.5 cm is just above the median for a girl on her first birthday, and below -3 SD on her second
const patient = { ...mockPatient, gender: 'female', birthDate: '2025-03-01' };
const firstBirthday = '2026-03-01T10:00:00.000+0000';
const pastVisit = {
  ...mockVisit,
  startDatetime: '2026-03-01T08:00:00.000+0000',
  stopDatetime: '2026-03-01T16:00:00.000+0000',
} as unknown as Visit;

const isStunted = 'height && calcHeightForAgeZscore(height) < -2';

const textField = (id: string, label: string, extra: Partial<FormField> = {}) =>
  ({
    id,
    label,
    type: 'obs',
    questionOptions: { rendering: 'text', concept: notesConcept },
    ...extra,
  } as FormField);

const height = {
  id: 'height',
  label: 'Height',
  type: 'obs',
  questionOptions: { rendering: 'number', concept: heightConcept },
} as FormField;

const score = textField('score', 'Height for age', {
  questionOptions: {
    rendering: 'text',
    concept: scoreConcept,
    calculate: { calculateExpression: 'calcHeightForAgeZscore(height)' },
  },
});

const encounterDate = {
  id: 'visitDate',
  label: 'Visit date',
  type: 'encounterDatetime',
  datePickerFormat: 'calendar',
  questionOptions: { rendering: 'date' },
} as FormField;

const encounter = {
  uuid: 'encounter-uuid',
  encounterDatetime: firstBirthday,
  encounterType: { uuid: 'encounter-type' },
  location: { uuid: 'location' },
  patient: { uuid: patient.id },
  encounterProviders: [],
  orders: [],
  diagnoses: [],
  obs: [
    { uuid: 'height-obs', concept: { uuid: heightConcept }, value: 74.5, formFieldPath: 'rfe-forms-height' },
    { uuid: 'score-obs', concept: { uuid: scoreConcept }, value: '0', formFieldPath: 'rfe-forms-score' },
  ].map((obs) => ({ ...obs, formFieldNamespace: 'rfe-forms' })),
};

describe('Z-scores of a measurement taken on an earlier date', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-01T12:00:00Z'));
    vi.mocked(useSession).mockReturnValue(mockSessionDataResponse.data);
    vi.mocked(usePatient).mockReturnValue({ isLoading: false, patient, patientUuid: patient.id, error: null });
    mockOpenmrsFetch.mockImplementation((url) =>
      Promise.resolve({
        data: url.includes('/encounter/encounter-uuid') ? encounter : { results: [] },
      } as unknown as FetchResponse),
    );
    mockSaveEncounter.mockReset();
    mockSaveEncounter.mockResolvedValue({
      data: { uuid: 'encounter-uuid', orders: [], diagnoses: [] },
    } as unknown as FetchResponse);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses the age at the visit when a past visit is entered later', async () => {
    const validators = [{ type: 'js_expression', failsWhenExpression: isStunted, message: 'Child is stunted' }];
    await renderForm([height, { ...score, validators }]);

    await user.type(await screen.findByRole('spinbutton', { name: /^height/i }), '74.5');
    await user.tab();
    await waitFor(() => expect(scoreInput()).toHaveValue('0'));
    await user.click(screen.getByRole('button', { name: /^save/i }));

    await waitFor(() => expect(mockSaveEncounter).toHaveBeenCalledOnce());
    const { obs } = mockSaveEncounter.mock.calls[0][1];
    expect(obs.map(({ value }) => value)).toEqual([74.5, '0']);
  });

  it('uses the age at the encounter in a repeated group that is added later', async () => {
    const group = {
      id: 'group',
      label: 'Group',
      type: 'obsGroup',
      questionOptions: { rendering: 'repeating', concept: 'group-concept' },
      questions: [
        { ...score, id: 'groupScore', label: 'Group score' },
        textField('groupNotes', 'Group notes', { hide: { hideWhenExpression: isStunted } }),
      ],
    } as FormField;
    await renderForm([height, group], { encounterUUID: encounter.uuid });

    await user.click(await screen.findByRole('button', { name: 'Add' }));

    await waitFor(() => expect(screen.getAllByRole('textbox', { name: /^group score/i })).toHaveLength(2));
    await waitFor(() => expect(screen.getAllByRole('textbox', { name: /^group score/i })[1]).toHaveValue('0'));
    expect(screen.getAllByRole('textbox', { name: /^group notes/i })).toHaveLength(2);
  });

  it('keeps the saved z-score when an encounter is edited later', async () => {
    await renderForm([height, score, textField('notes', 'Notes')], { encounterUUID: encounter.uuid });

    await waitFor(() => expect(scoreInput()).toHaveValue('0'));
    await user.type(screen.getByRole('textbox', { name: /^notes/i }), 'x');
    await user.tab();
    await user.click(screen.getByRole('button', { name: /^save/i }));

    await waitFor(() => expect(mockSaveEncounter).toHaveBeenCalledOnce());
    const { obs } = mockSaveEncounter.mock.calls[0][1];
    expect(obs.map(({ value }) => value)).toEqual(['x']);
  });

  it('uses the age at the encounter when the height is corrected later', async () => {
    await renderForm([height, score], { encounterUUID: encounter.uuid });

    const input = await screen.findByRole('spinbutton', { name: /^height/i });
    await user.clear(input);
    await user.type(input, '74.6');
    await user.tab();

    await waitFor(() => expect(scoreInput()).toHaveValue('0'));
  });

  it('shows the saved z-score when an encounter is viewed later', async () => {
    await renderForm([height, score], { encounterUUID: encounter.uuid, mode: 'view' });

    expect(await screen.findByText('0')).toBeInTheDocument();
    expect(screen.queryByText('-4')).not.toBeInTheDocument();
  });

  it('follows the encounter date entered in the form', async () => {
    await renderForm([encounterDate, height, score], {
      visit: { ...pastVisit, startDatetime: '2025-03-01T08:00:00.000+0000', stopDatetime: null },
    });

    await user.type(await screen.findByRole('spinbutton', { name: /^height/i }), '74.5');
    await user.tab();
    await waitFor(() => expect(scoreInput()).toHaveValue('-4'));

    fireEvent.change(screen.getByLabelText(/visit date/i), { target: { value: '2026-03-01' } });
    await waitFor(() => expect(scoreInput()).toHaveValue('0'));
  });

  it('uses the age at the encounter in every kind of expression', async () => {
    const hide = { hideWhenExpression: isStunted };
    const answers = (id: string) => [
      { label: `${id} yes`, concept: `${id}-yes`, hide },
      { label: `${id} no`, concept: `${id}-no`, disable: { disableWhenExpression: isStunted } },
    ];
    await renderForm(
      [
        height,
        textField('hidden', 'Conditional field', { hide }),
        textField('disabled', 'Can be disabled', { disabled: { disableWhenExpression: isStunted } }),
        textField('readonly', 'Can be read only', { readonly: isStunted }),
        textField('validated', 'Validated', {
          validators: [{ type: 'js_expression', failsWhenExpression: isStunted, message: 'Child is stunted' }],
        }),
        {
          ...textField('coded', 'Coded'),
          questionOptions: { rendering: 'radio', concept: notesConcept, answers: answers('coded') },
        } as FormField,
      ],
      { encounterUUID: encounter.uuid },
      [
        { label: 'Conditional section', isExpanded: 'true', hide, questions: [textField('inSection', 'In section')] },
      ] as unknown as FormSchema['pages'][0]['sections'],
      [
        {
          label: 'Conditional page',
          hide,
          sections: [{ label: 'Other', isExpanded: 'true', questions: [textField('inPage', 'In page')] }],
        },
      ] as unknown as FormSchema['pages'],
    );

    const expectNormalChild = () => {
      expect(screen.getByRole('textbox', { name: /^conditional field/i })).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: /^can be disabled/i })).toBeEnabled();
      expect(screen.getByRole('textbox', { name: /^can be read only/i })).not.toHaveAttribute('readonly');
      expect(screen.getByRole('radio', { name: 'coded yes' })).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: 'coded no' })).toBeEnabled();
      expect(screen.getByRole('textbox', { name: /^in section/i })).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: /^in page/i })).toBeInTheDocument();
    };

    // as the form opens
    const input = await screen.findByRole('spinbutton', { name: /^height/i });
    expectNormalChild();

    // after a change
    await user.clear(input);
    await user.type(input, '74.6');
    await user.tab();
    await user.type(screen.getByRole('textbox', { name: /^validated/i }), 'x');
    await user.tab();
    expectNormalChild();
    expect(screen.queryByText('Child is stunted')).not.toBeInTheDocument();

    // on save
    await user.click(screen.getByRole('button', { name: /^save/i }));
    await waitFor(() => expect(mockSaveEncounter).toHaveBeenCalledOnce());
  });

  describe('when the visit arrives after the form', () => {
    const heightWithDefault = {
      ...height,
      questionOptions: { ...height.questionOptions, defaultValue: 74.5 },
    } as FormField;

    it('recalculates the scores of default values', async () => {
      const { setVisit } = await renderForm([heightWithDefault, score], { visit: undefined });
      await waitFor(() => expect(scoreInput()).toHaveValue('-4'));

      await setVisit(pastVisit);
      await waitFor(() => expect(scoreInput()).toHaveValue('0'));
      await user.click(screen.getByRole('button', { name: /^save/i }));

      await waitFor(() => expect(mockSaveEncounter).toHaveBeenCalledOnce());
      const { obs } = mockSaveEncounter.mock.calls[0][1];
      expect(obs.map(({ value }) => value)).toEqual([74.5, '0']);
    });

    it('recalculates the scores when the visit arrives while they are being calculated', async () => {
      let finishLoading: (value: null) => void;
      vi.mocked(getConcept).mockReturnValueOnce(new Promise((resolve) => (finishLoading = resolve)));
      const slow = textField('slow', 'Slow', {
        questionOptions: {
          rendering: 'text',
          concept: notesConcept,
          calculate: { calculateExpression: "api.getConcept('any', 'custom:(uuid)')" },
        },
      });
      const { setVisit } = await renderForm([heightWithDefault, score, slow], { visit: undefined });
      await waitFor(() => expect(getConcept).toHaveBeenCalled());

      await setVisit(pastVisit);
      await act(async () => finishLoading(null));

      await waitFor(() => expect(scoreInput()).toHaveValue('0'));
    });

    it('keeps what was typed and updates the rules that use a score', async () => {
      const hide = { hideWhenExpression: isStunted };
      const doubled = textField('doubled', 'Doubled', {
        questionOptions: {
          rendering: 'text',
          concept: notesConcept,
          calculate: { calculateExpression: 'height * 2' },
        },
      });
      const { setVisit } = await renderForm(
        [
          height,
          score,
          doubled,
          textField('conditional', 'Conditional field', { hide }),
          textField('readonly', 'Can be read only', { readonly: isStunted }),
        ],
        { visit: undefined },
        [
          { label: 'Conditional section', isExpanded: 'true', hide, questions: [textField('inSection', 'In section')] },
        ] as unknown as FormSchema['pages'][0]['sections'],
        [
          {
            label: 'Conditional page',
            hide,
            sections: [{ label: 'Other', isExpanded: 'true', questions: [textField('inPage', 'In page')] }],
          },
        ] as unknown as FormSchema['pages'],
      );
      await user.type(await screen.findByRole('spinbutton', { name: /^height/i }), '74.5');
      await user.tab();
      await waitFor(() => expect(scoreInput()).toHaveValue('-4'));
      expect(screen.queryByRole('textbox', { name: /^conditional field/i })).not.toBeInTheDocument();
      const doubledInput = screen.getByRole('textbox', { name: /^doubled/i });
      await user.clear(doubledInput);
      await user.type(doubledInput, 'my own value');
      await user.tab();

      await setVisit(pastVisit);

      await waitFor(() => expect(scoreInput()).toHaveValue('0'));
      expect(screen.getByRole('spinbutton', { name: /^height/i })).toHaveValue(74.5);
      expect(screen.getByRole('textbox', { name: /^doubled/i })).toHaveValue('my own value');
      expect(screen.getByRole('textbox', { name: /^conditional field/i })).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: /^can be read only/i })).not.toHaveAttribute('readonly');
      expect(screen.getByRole('textbox', { name: /^in section/i })).toBeInTheDocument();
      expect(screen.getByRole('textbox', { name: /^in page/i })).toBeInTheDocument();
    });
  });

  function scoreInput() {
    return screen.getByRole('textbox', { name: /^height for age/i });
  }

  async function renderForm(
    questions: Array<FormField>,
    props: Partial<React.ComponentProps<typeof FormEngine>> = {},
    otherSections: FormSchema['pages'][0]['sections'] = [],
    otherPages: FormSchema['pages'] = [],
  ) {
    const formJson = {
      name: 'Growth',
      processor: 'EncounterFormProcessor',
      uuid: 'growth-form',
      referencedForms: [],
      encounterType: 'encounter-type',
      pages: [
        { label: 'Growth', sections: [{ label: 'Measurements', isExpanded: 'true', questions }, ...otherSections] },
        ...otherPages,
      ],
    } as FormSchema;
    const engineProps = { formJson: structuredClone(formJson), patientUUID: patient.id, visit: pastVisit, ...props };
    let rerender: ReturnType<typeof render>['rerender'];
    await act(async () => {
      ({ rerender } = render(<FormEngine {...engineProps} />));
    });
    return { setVisit: (visit: Visit) => act(async () => rerender(<FormEngine {...engineProps} visit={visit} />)) };
  }
});
