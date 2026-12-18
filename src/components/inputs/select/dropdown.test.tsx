import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ObsAdapter } from '../../../adapters/obs-adapter';
import { buildField, renderWithFormContext } from '../../../test-support';
import { FormFieldRenderer } from '../../renderer/field/form-field-renderer.component';
import Dropdown from './dropdown.component';

const CONCEPT_UUID = '1c43b05b-b6d8-4eb5-8f37-0b14f5347568';
const ANSWER_HIV = '6ddd933a-e65c-4f35-8884-c555b50c55e1';
const ANSWER_ONCOLOGY = '12f7be3d-fb5d-47dc-b5e3-56c501be80a6';
const ANSWER_MALARIA = '14cd2628-8a33-4b93-9c10-43989950bba0';
const EXISTING_OBS_UUID = '305ed1fc-c1fd-11eb-8529-0242ac130003';

function createDropdownField(overrides: Parameters<typeof buildField>[0] = { id: 'patient-past-program' }) {
  return buildField({
    label: 'Patient past program.',
    ...overrides,
    id: overrides.id ?? 'patient-past-program',
    questionOptions: {
      rendering: 'select',
      concept: CONCEPT_UUID,
      answers: [
        {
          label: 'HIV Care and Treatment',
          concept: ANSWER_HIV,
        },
        {
          label: 'Oncology Screening and Diagnosis Program',
          concept: ANSWER_ONCOLOGY,
        },
        {
          label: 'Fight Malaria Initiative',
          concept: ANSWER_MALARIA,
        },
      ],
      ...overrides.questionOptions,
    },
  });
}

describe('Dropdown input field', () => {
  it('should record new obs when an option is selected', async () => {
    const user = userEvent.setup();
    const field = createDropdownField();

    const { getContext } = renderWithFormContext(<FormFieldRenderer fieldId={field.id} valueAdapter={ObsAdapter} />, {
      fields: [field],
      initialValues: { [field.id]: null },
    });

    const dropdownWidget = await screen.findByRole('combobox', { name: /Patient past program\./i });
    expect(field.meta.submission).toBeNull();

    await user.click(dropdownWidget);
    await user.click(screen.getByRole('option', { name: 'Fight Malaria Initiative' }));

    expect(getContext().methods.getValues(field.id)).toBe(ANSWER_MALARIA);
    expect(field.meta.submission?.newValue).toEqual({
      concept: CONCEPT_UUID,
      formFieldNamespace: 'rfe-forms',
      formFieldPath: 'rfe-forms-patient-past-program',
      value: ANSWER_MALARIA,
    });
  });

  it('should edit existing obs when selection changes', async () => {
    const user = userEvent.setup();
    const field = createDropdownField({
      id: 'patient-past-program',
      meta: {
        initialValue: {
          omrsObject: {
            uuid: EXISTING_OBS_UUID,
            concept: { uuid: CONCEPT_UUID },
            value: { uuid: ANSWER_HIV, display: 'HIV Care and Treatment' },
            formFieldNamespace: 'rfe-forms',
            formFieldPath: 'rfe-forms-patient-past-program',
          },
          refinedValue: ANSWER_HIV,
        },
      },
    });

    renderWithFormContext(<FormFieldRenderer fieldId={field.id} valueAdapter={ObsAdapter} />, {
      fields: [field],
      initialValues: { [field.id]: ANSWER_HIV },
      context: { sessionMode: 'edit' },
    });

    const dropdownWidget = await screen.findByRole('combobox', { name: /Patient past program\./i });
    expect(dropdownWidget).toHaveTextContent('HIV Care and Treatment');

    await user.click(dropdownWidget);
    await user.click(screen.getByRole('option', { name: 'Oncology Screening and Diagnosis Program' }));

    expect(field.meta.submission?.newValue).toEqual({
      uuid: EXISTING_OBS_UUID,
      value: ANSWER_ONCOLOGY,
      formFieldNamespace: 'rfe-forms',
      formFieldPath: 'rfe-forms-patient-past-program',
    });
  });

  it('should clear selection and void existing obs when "Choose an option" is selected', async () => {
    const user = userEvent.setup();
    const field = createDropdownField({
      id: 'patient-past-program',
      meta: {
        initialValue: {
          omrsObject: {
            uuid: EXISTING_OBS_UUID,
            concept: { uuid: CONCEPT_UUID },
            value: { uuid: ANSWER_HIV, display: 'HIV Care and Treatment' },
            formFieldNamespace: 'rfe-forms',
            formFieldPath: 'rfe-forms-patient-past-program',
          },
          refinedValue: ANSWER_HIV,
        },
      },
    });

    const { getContext } = renderWithFormContext(<FormFieldRenderer fieldId={field.id} valueAdapter={ObsAdapter} />, {
      fields: [field],
      initialValues: { [field.id]: ANSWER_HIV },
      context: { sessionMode: 'edit' },
    });

    const dropdownWidget = await screen.findByRole('combobox', { name: /Patient past program\./i });

    await user.click(dropdownWidget);
    await user.click(screen.getByRole('option', { name: 'Oncology Screening and Diagnosis Program' }));

    await user.click(dropdownWidget);
    await user.click(screen.getByRole('option', { name: 'Choose an option' }));

    expect(getContext().methods.getValues(field.id)).toBeNull();
    expect(field.meta.submission?.newValue).toBeNull();
    expect(field.meta.submission?.voidedValue).toEqual({
      uuid: EXISTING_OBS_UUID,
      voided: true,
    });
  });

  it('filters out hidden options and supports answers keyed by value', async () => {
    const user = userEvent.setup();
    const setFieldValue = vi.fn();
    const field = createDropdownField({
      id: 'program-by-value',
      questionOptions: {
        rendering: 'select',
        concept: CONCEPT_UUID,
        answers: [
          { label: 'Visible Value Option', value: 'val-visible' },
          { label: 'Hidden Legacy Option', value: 'val-hidden', isHidden: true },
        ],
      },
    });

    renderWithFormContext(
      <Dropdown field={field} value={null} errors={[]} warnings={[]} setFieldValue={setFieldValue} />,
      { fields: [field] },
    );

    await user.click(screen.getByRole('combobox', { name: /Patient past program\./i }));

    expect(screen.getByRole('option', { name: 'Choose an option' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'Visible Value Option' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: 'Hidden Legacy Option' })).not.toBeInTheDocument();

    await user.click(screen.getByRole('option', { name: 'Visible Value Option' }));
    expect(setFieldValue).toHaveBeenCalledWith('val-visible');
  });

  it.each(['view', 'embedded-view'] as const)(
    'renders the display label via FieldValueView in %s mode',
    (sessionMode) => {
      const field = createDropdownField();

      renderWithFormContext(
        <Dropdown field={field} value={ANSWER_HIV} errors={[]} warnings={[]} setFieldValue={vi.fn()} />,
        {
          fields: [field],
          context: { sessionMode },
        },
      );

      expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
      expect(screen.getByText('HIV Care and Treatment')).toBeInTheDocument();
    },
  );

  it('displays validation error and warning messages when enabled', () => {
    const field = createDropdownField({ id: 'status-dropdown' });

    const { unmount } = renderWithFormContext(
      <Dropdown
        field={field}
        value={null}
        errors={[{ resultType: 'error', message: 'Selection is required' }]}
        warnings={[]}
        setFieldValue={vi.fn()}
      />,
      { fields: [field] },
    );

    expect(screen.getByText('Selection is required')).toBeInTheDocument();
    unmount();

    renderWithFormContext(
      <Dropdown
        field={field}
        value={null}
        errors={[]}
        warnings={[{ resultType: 'warning', message: 'Verify historical enrollment' }]}
        setFieldValue={vi.fn()}
      />,
      { fields: [field] },
    );

    expect(screen.getByText('Verify historical enrollment')).toBeInTheDocument();
  });

  it('disables the combobox when isDisabled is true and renders nothing when isHidden is true', () => {
    const disabledField = createDropdownField({ id: 'disabled-dropdown', isDisabled: true });

    const { unmount } = renderWithFormContext(
      <Dropdown field={disabledField} value={null} errors={[]} warnings={[]} setFieldValue={vi.fn()} />,
      { fields: [disabledField] },
    );

    expect(screen.getByRole('combobox', { name: /Patient past program\./i })).toBeDisabled();
    unmount();

    const hiddenField = createDropdownField({ id: 'hidden-dropdown', isHidden: true });
    renderWithFormContext(
      <Dropdown field={hiddenField} value={null} errors={[]} warnings={[]} setFieldValue={vi.fn()} />,
      { fields: [hiddenField] },
    );

    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });
});
