import React from 'react';
import { vi, describe, it, expect, beforeEach } from 'vitest';
import userEvent from '@testing-library/user-event';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { getAttachmentByUuid, launchWorkspace2, usePatient, useSession } from '@openmrs/esm-framework';
import * as api from '../../../api';
import { type FormSchema, type OpenmrsEncounter, type SessionMode } from '../../../types';
import { annotationTestForm } from '__mocks__/forms';
import { mockPatient } from '__mocks__/patient.mock';
import { mockSessionDataResponse } from '__mocks__/session.mock';
import FormEngine from '../../../form-engine.component';

const mockUsePatient = vi.mocked(usePatient);
const mockUseSession = vi.mocked(useSession);
const mockLaunchWorkspace = vi.mocked(launchWorkspace2);
const mockGetAttachmentByUuid = vi.mocked(getAttachmentByUuid);

const patientUuid = '8673ee4f-e2ab-4077-ba55-4980f408773e';
const annotationConcept = '00000000-0000-0000-0000-000000000000';
const templateLabels = ['Front Body', 'Leg', 'Body Front Side View', 'Front and Back View', 'Chest'];

const annotatedImage =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==';

const editorResult = {
  base64Content: annotatedImage,
  fileName: 'front-body.png',
  fileType: 'image',
  fileDescription: 'Bruise on the left arm',
};

const storedAnnotationUuid = 'stored-annotation-uuid';

const storedAnnotationEncounter = {
  uuid: 'encounter-uuid',
  encounterDatetime: '2026-12-01T09:00:00.000+0000',
  encounterType: { uuid: 'e22e39fd-7db2-45e7-80f1-60fa0d5a4378' },
  location: { uuid: 'location-uuid' },
  patient: { uuid: patientUuid },
  encounterProviders: [],
  orders: [],
  diagnoses: [],
  obs: [
    {
      uuid: storedAnnotationUuid,
      concept: { uuid: annotationConcept },
      formFieldNamespace: 'rfe-forms',
      formFieldPath: 'rfe-forms-bodyAnnotation-001',
      voided: false,
    },
  ],
} as unknown as OpenmrsEncounter;

// The encounter returned by the backend when the form is opened
let savedEncounter: OpenmrsEncounter = null;

vi.mock('../../../api', async () => {
  const originalModule = (await vi.importActual('../../../api')) as object;
  return {
    ...originalModule,
    getPreviousEncounter: vi.fn().mockImplementation(() => Promise.resolve(null)),
    getConcept: vi.fn().mockImplementation(() => Promise.resolve(null)),
    saveEncounter: vi.fn().mockImplementation(() =>
      Promise.resolve({
        data: {
          uuid: 'encounter-uuid',
          patient: { uuid: '8673ee4f-e2ab-4077-ba55-4980f408773e' },
          obs: [],
          orders: [],
          diagnoses: [],
        },
      }),
    ),
    createAttachment: vi.fn().mockImplementation(() => Promise.resolve({ data: { uuid: 'new-attachment-uuid' } })),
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

// Clicks a template's edit button and returns the props the form engine sent to the annotation editor
const openEditor = async (user: ReturnType<typeof userEvent.setup>, buttonName: RegExp, templateIndex = 0) => {
  await user.click(screen.getAllByRole('button', { name: buttonName })[templateIndex]);
  expect(mockLaunchWorkspace).toHaveBeenCalledTimes(1);
  const [workspaceName, editorProps] = mockLaunchWorkspace.mock.calls[0] as [string, any];
  expect(workspaceName).toBe('annotation-editor-workspace');
  return editorProps;
};

describe('PredefinedAnnotation', () => {
  const user = userEvent.setup();

  beforeEach(() => {
    vi.clearAllMocks();
    mockLaunchWorkspace.mockReset();
    mockGetAttachmentByUuid.mockReset();
    savedEncounter = null;
    mockUsePatient.mockImplementation(() => ({
      patient: mockPatient,
      isLoading: false,
      error: undefined,
      patientUuid: mockPatient.id,
    }));
    mockUseSession.mockImplementation(() => mockSessionDataResponse.data);
  });

  it('still shows the body templates when you edit a form that was saved without drawing on them', async () => {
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

  it('opens the drawing editor with the right body image when you click Annotate', async () => {
    await renderForm('enter');

    const editorProps = await openEditor(user, /annotate/i);

    expect(editorProps).toEqual(
      expect.objectContaining({
        title: 'Front Body',
        templateSrc: expect.stringMatching(/^data:image\/png;base64,/),
        annotatedTemplateSrc: undefined,
        annotationComments: null,
        onSave: expect.any(Function),
      }),
    );
  });

  it('shows your drawing in place of the blank template after you save in the editor', async () => {
    await renderForm('enter');

    const { onSave } = await openEditor(user, /annotate/i);
    await act(async () => onSave(editorResult));

    expect(screen.getByRole('img', { name: 'Front Body' })).toHaveAttribute('src', annotatedImage);
    // the annotated template now offers "Edit annotation"; the other four still offer "Annotate"
    expect(screen.getByRole('button', { name: /edit annotation/i })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /^annotate$/i })).toHaveLength(templateLabels.length - 1);
  });

  it('uploads your drawing for the right template when you save the form', async () => {
    const mockSaveEncounter = vi.mocked(api.saveEncounter);
    const mockCreateAttachment = vi.mocked(api.createAttachment);
    await renderForm('enter');

    const { onSave } = await openEditor(user, /annotate/i);
    await act(async () => onSave(editorResult));
    await user.click(screen.getByRole('button', { name: /save/i }));

    await waitFor(() => expect(mockCreateAttachment).toHaveBeenCalledTimes(1));

    // the annotation is uploaded to the attachment endpoint, not sent as an obs in the encounter
    const [, encounterPayload] = mockSaveEncounter.mock.calls[0];
    expect(encounterPayload.obs ?? []).not.toContainEqual(expect.objectContaining({ concept: annotationConcept }));

    const [patient, encounterUuid, attachment] = mockCreateAttachment.mock.calls[0];
    expect(patient).toBe(patientUuid);
    expect(encounterUuid).toBe('encounter-uuid');
    expect(attachment).toEqual(
      expect.objectContaining({
        ...editorResult,
        templateId: '001',
        formFieldNamespace: 'rfe-forms',
        formFieldPath: 'rfe-forms-bodyAnnotation-001',
      }),
    );
  });

  it('shows your earlier drawing and lets you keep editing it when you reopen the form', async () => {
    savedEncounter = storedAnnotationEncounter;
    mockGetAttachmentByUuid.mockResolvedValue({
      data: {
        uuid: storedAnnotationUuid,
        filename: 'front-body.png',
        comment: 'Old bruise',
        bytesContentFamily: 'IMAGE',
      },
    } as any);

    await renderForm('edit');

    await waitFor(() =>
      expect(screen.getByRole('img', { name: 'Front Body' })).toHaveAttribute(
        'src',
        expect.stringContaining(`/attachment/${storedAnnotationUuid}/bytes`),
      ),
    );

    const editorProps = await openEditor(user, /edit annotation/i);
    expect(editorProps).toEqual(
      expect.objectContaining({
        title: 'Front Body',
        annotatedTemplateSrc: expect.stringContaining(`/attachment/${storedAnnotationUuid}/bytes`),
        annotationComments: 'Old bruise',
      }),
    );
  });

  it('replaces the old drawing with the new one when you draw on it again', async () => {
    const mockSaveEncounter = vi.mocked(api.saveEncounter);
    const mockCreateAttachment = vi.mocked(api.createAttachment);
    savedEncounter = storedAnnotationEncounter;
    mockGetAttachmentByUuid.mockResolvedValue({
      data: {
        uuid: storedAnnotationUuid,
        filename: 'front-body.png',
        comment: 'Old bruise',
        bytesContentFamily: 'IMAGE',
      },
    } as any);

    await renderForm('edit');
    await screen.findByRole('button', { name: /edit annotation/i });

    const { onSave } = await openEditor(user, /edit annotation/i);
    await act(async () => onSave(editorResult));
    expect(screen.getByRole('img', { name: 'Front Body' })).toHaveAttribute('src', annotatedImage);

    await user.click(screen.getByRole('button', { name: /save/i }));
    await waitFor(() => expect(mockCreateAttachment).toHaveBeenCalledTimes(1));

    // the old annotation is voided in the encounter...
    const [, encounterPayload] = mockSaveEncounter.mock.calls[0];
    expect(encounterPayload.obs).toContainEqual({ uuid: storedAnnotationUuid, voided: true });
    // ...and the new one is uploaded against the same template
    expect(mockCreateAttachment.mock.calls[0][2]).toEqual(
      expect.objectContaining({ ...editorResult, templateId: '001', formFieldPath: 'rfe-forms-bodyAnnotation-001' }),
    );
  });
});
