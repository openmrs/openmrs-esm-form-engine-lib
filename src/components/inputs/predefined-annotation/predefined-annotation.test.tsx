import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { usePatient, useSession } from '@openmrs/esm-framework';
import * as api from '../../../api';
import { type FormSchema, type OpenmrsEncounter, type SessionMode } from '../../../types';
import { annotationTestForm } from '__mocks__/forms';
import { mockPatient } from '__mocks__/patient.mock';
import { mockSessionDataResponse } from '__mocks__/session.mock';
import FormEngine from '../../../form-engine.component';

const mockUsePatient = vi.mocked(usePatient);
const mockUseSession = vi.mocked(useSession);

const patientUuid = '8673ee4f-e2ab-4077-ba55-4980f408773e';
const annotationConcept = '00000000-0000-0000-0000-000000000000';
const templateLabels = ['Front Body', 'Leg', 'Body Front Side View', 'Front and Back View', 'Chest'];

// The encounter returned by the backend when the form is opened
let savedEncounter: OpenmrsEncounter = null;

vi.mock('../../../api', async () => {
  const originalModule = (await vi.importActual('../../../api')) as object;
  return {
    ...originalModule,
    getPreviousEncounter: vi.fn().mockImplementation(() => Promise.resolve(null)),
    getConcept: vi.fn().mockImplementation(() => Promise.resolve(null)),
    saveEncounter: vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve({ data: { uuid: 'encounter-uuid', obs: [], orders: [], diagnoses: [] } }),
      ),
  };
});

vi.mock('../../../hooks/useConcepts', () => ({
  useConcepts: vi.fn().mockImplementation(() => ({
    isLoading: false,
    concepts: [],
    error: undefined,
  })),
}));

vi.mock('../../../hooks/useEncounterRole', () => ({
  useEncounterRole: vi.fn().mockReturnValue({
    isLoading: false,
    encounterRole: { name: 'Clinician', uuid: 'clinician-uuid' },
    error: undefined,
  }),
}));

vi.mock('../../../hooks/useEncounter', () => ({
  useEncounter: vi.fn().mockImplementation(() => ({
    encounter: savedEncounter,
    isLoading: false,
    error: undefined,
  })),
}));

const renderForm = async (mode: SessionMode) => {
  await act(async () => {
    render(
      <FormEngine
        formJson={structuredClone(annotationTestForm) as FormSchema}
        patientUUID={patientUuid}
        mode={mode}
        encounterUUID={mode === 'edit' ? 'encounter-uuid' : null}
      />,
    );
  });
};

describe('PredefinedAnnotation', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    savedEncounter = null;
    mockUsePatient.mockImplementation(() => ({
      patient: mockPatient,
      isLoading: false,
      error: undefined,
      patientUuid: mockPatient.id,
    }));
    mockUseSession.mockImplementation(() => mockSessionDataResponse.data);
  });

  it('shows the templates when editing a form that was saved without an annotation', async () => {
    const mockSaveEncounter = vi.mocked(api.saveEncounter);

    // 1. Save a new form without annotating
    await renderForm('enter');
    await user.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(mockSaveEncounter).toHaveBeenCalledTimes(1));

    const [, savedPayload] = mockSaveEncounter.mock.calls[0];
    expect(savedPayload.obs ?? []).not.toContainEqual(expect.objectContaining({ concept: annotationConcept }));

    // 2. Reopen the saved encounter in edit mode
    savedEncounter = {
      ...savedPayload,
      uuid: 'encounter-uuid',
      patient: { uuid: patientUuid },
      encounterProviders: savedPayload.encounterProviders ?? [],
      obs: savedPayload.obs ?? [],
    };
    cleanup();
    await renderForm('edit');

    // 3. The annotation field renders its templates without an error
    expect(screen.queryByText(/error rendering field/i)).not.toBeInTheDocument();
    templateLabels.forEach((label) => expect(screen.getByRole('img', { name: label })).toBeInTheDocument());
    expect(screen.getAllByRole('button', { name: /annotate/i })).toHaveLength(templateLabels.length);
  });
});
