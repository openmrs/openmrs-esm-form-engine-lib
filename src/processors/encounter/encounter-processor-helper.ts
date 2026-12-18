import {
  type AttachmentFieldValue,
  type FormField,
  type FormProcessorContextProps,
  type OpenmrsEncounter,
  type OpenmrsObs,
  type PatientIdentifier,
  type PatientProgram,
  type PatientProgramPayload,
  type PersonAttribute,
} from '../../types';
import { createAttachment, savePatientIdentifier, savePersonAttribute, saveProgramEnrollment } from '../../api';
import { getEncounterDateWithinVisit, hasRendering, hasSubmission } from '../../utils/common-utils';
import dayjs from 'dayjs';
import { assignedObsIds, constructObs, voidObs } from '../../adapters/obs-adapter';
import { type FormContextProps } from '../../provider/form-provider';
import { ConceptTrue } from '../../constants';
import { DefaultValueValidator } from '../../validators/default-value-validator';
import { cloneRepeatField } from '../../components/repeat/helpers';
import { assignedOrderIds } from '../../adapters/orders-adapter';
import { type OpenmrsResource } from '@openmrs/esm-framework';
import { assignedDiagnosesIds } from '../../adapters/encounter-diagnosis-adapter';

type MutableSessionProps = {
  encounterRole: string;
  encounterProvider: string;
  encounterDate?: Date;
  encounterLocation: string;
};

export function prepareEncounter(
  context: FormContextProps,
  encounterDate: Date | undefined,
  encounterRole: string,
  encounterProvider: string,
  location: string,
) {
  const { patient, formJson, domainObjectValue: encounter, formFields, visit, deletedFields } = context;
  const allFormFields = [...formFields, ...deletedFields];
  const obsForSubmission = [];
  prepareObs(obsForSubmission, allFormFields);
  const ordersForSubmission = prepareOrders(allFormFields);
  const diagnosesForSubmission = prepareDiagnosis(allFormFields);

  let encounterForSubmission: OpenmrsEncounter = {};

  if (encounter) {
    Object.assign(encounterForSubmission, encounter);
    // update encounter providers
    const hasCurrentProvider =
      encounterForSubmission.encounterProviders.findIndex(
        (encProvider) => encProvider.provider.uuid == encounterProvider,
      ) !== -1;
    if (!hasCurrentProvider) {
      encounterForSubmission.encounterProviders = [
        ...encounterForSubmission.encounterProviders,
        {
          provider: encounterProvider,
          encounterRole,
        },
      ];
    }
    // TODO: Question: Should we be editing the location, form and visit here?
    if (encounterDate) {
      encounterForSubmission.encounterDatetime = encounterDate;
    }
    encounterForSubmission.location = location;
    encounterForSubmission.form = {
      uuid: formJson.uuid,
    };
    if (visit) {
      encounterForSubmission.visit = visit.uuid;
    }
    encounterForSubmission.obs = obsForSubmission;
    encounterForSubmission.orders = ordersForSubmission;
    encounterForSubmission.diagnoses = diagnosesForSubmission;
  } else {
    encounterForSubmission = {
      patient: patient.id,
      location: location,
      encounterType: formJson.encounterType,
      encounterProviders: [
        {
          provider: encounterProvider,
          encounterRole,
        },
      ],
      obs: obsForSubmission,
      form: {
        uuid: formJson.uuid,
      },
      visit: visit?.uuid,
      orders: ordersForSubmission,
      diagnoses: diagnosesForSubmission,
    };
    if (encounterDate) {
      encounterForSubmission.encounterDatetime = encounterDate;
    }
  }
  return encounterForSubmission;
}

export function preparePatientIdentifiers(fields: FormField[], encounterLocation: string): PatientIdentifier[] {
  return fields
    .filter((field) => field.type === 'patientIdentifier' && hasSubmission(field))
    .map((field) => field.meta.submission.newValue);
}

export function savePatientIdentifiers(patient: fhir.Patient, identifiers: PatientIdentifier[]) {
  return identifiers.map((patientIdentifier) => {
    return savePatientIdentifier(patientIdentifier, patient.id);
  });
}

export function preparePersonAttributes(fields: FormField[]): PersonAttribute[] {
  return fields
    .filter((field) => field.type === 'personAttribute' && hasSubmission(field))
    .map((field) => field.meta.submission.newValue);
}

export function savePersonAttributes(patient: fhir.Patient, attributes: PersonAttribute[]) {
  return attributes.map((personAttribute) => {
    return savePersonAttribute(personAttribute, patient.id);
  });
}

export function preparePatientPrograms(
  fields: FormField[],
  patient: fhir.Patient,
  currentPatientPrograms: Array<PatientProgram>,
): Array<PatientProgramPayload> {
  const programStateFields = fields.filter((field) => field.type === 'programState' && hasSubmission(field));
  const programMap = new Map<string, PatientProgramPayload>();
  programStateFields.forEach((field) => {
    const programUuid = field.questionOptions.programUuid;
    const newState = field.meta.submission.newValue;
    const existingProgramEnrollment = currentPatientPrograms.find((program) => program.program.uuid === programUuid);

    if (existingProgramEnrollment) {
      if (programMap.has(programUuid)) {
        programMap.get(programUuid).states.push(newState);
      } else {
        programMap.set(programUuid, {
          uuid: existingProgramEnrollment.uuid,
          states: [newState],
        });
      }
    } else {
      if (programMap.has(programUuid)) {
        programMap.get(programUuid).states.push(newState);
      } else {
        programMap.set(programUuid, {
          patient: patient.id,
          program: programUuid,
          states: [newState],
          dateEnrolled: dayjs().format(),
        });
      }
    }
  });
  return Array.from(programMap.values());
}

export function savePatientPrograms(patientPrograms: PatientProgramPayload[]) {
  const ac = new AbortController();
  return Promise.all(patientPrograms.map((programPayload) => saveProgramEnrollment(programPayload, ac)));
}

export function saveAttachments(fields: FormField[], encounter: OpenmrsEncounter, abortController: AbortController) {
  const complexFields = fields?.filter((field) => field?.questionOptions.rendering === 'file' && hasSubmission(field));

  if (!complexFields?.length) {
    return [];
  }

  const allPromises = complexFields.flatMap((field) => {
    const patientUuid = typeof encounter?.patient === 'string' ? encounter?.patient : encounter?.patient?.uuid;
    const attachments = (field.meta.submission.newValue as AttachmentFieldValue[]) ?? [];
    return attachments.map((attachment) => createAttachment(patientUuid, encounter.uuid, attachment));
  });

  return Promise.all(allPromises);
}

export function getMutableSessionProps(context: FormContextProps): MutableSessionProps {
  const {
    formFields,
    location,
    currentProvider,
    customDependencies,
    sessionDate,
    domainObjectValue: encounter,
    visit,
  } = context;
  const { defaultEncounterRole } = customDependencies;
  const encounterRole =
    formFields.find((field) => field.type === 'encounterRole')?.meta.submission?.newValue || defaultEncounterRole?.uuid;
  const encounterProvider =
    formFields.find((field) => field.type === 'encounterProvider')?.meta.submission?.newValue || currentProvider.uuid;
  const explicitEncounterDate = formFields.find((field) => field.type === 'encounterDatetime')?.meta.submission
    ?.newValue as Date | undefined;
  // Stopped visits need an explicit datetime because the backend defaults omitted
  // encounter datetimes to server "now", which can be outside the visit window.
  // Active visits should use the backend default so client clock skew does not
  // submit future encounter datetimes.
  const defaultEncounterDate = visit?.stopDatetime ? sessionDate : undefined;
  // A date chosen in the form can fall just outside the visit on the day it started
  // or stopped (a date-only picker gives 00:00), which the backend rejects. An edited
  // encounter whose date was not changed keeps its stored date.
  const encounterDate = explicitEncounterDate
    ? getEncounterDateWithinVisit(explicitEncounterDate, visit)
    : encounter?.encounterDatetime
    ? new Date(encounter.encounterDatetime)
    : defaultEncounterDate;
  const encounterLocation =
    formFields.find((field) => field.type === 'encounterLocation')?.meta.submission?.newValue ||
    encounter?.location?.uuid ||
    location.uuid;
  return {
    encounterRole: encounterRole as string,
    encounterProvider: encounterProvider as string,
    encounterDate,
    encounterLocation: encounterLocation as string,
  };
}

// Helpers

function prepareObs(obsForSubmission: OpenmrsObs[], fields: FormField[]) {
  fields
    .filter((field) => hasSubmittableObs(field))
    .forEach((field) => processObsField(obsForSubmission, field, fields));
}

function processObsField(obsForSubmission: OpenmrsObs[], field: FormField, fields: FormField[]) {
  if (isFieldHidden(field) && field.meta.initialValue.omrsObject) {
    voidStoredObs(obsForSubmission, field);
    return;
  }

  if (field.type === 'obsGroup') {
    processObsGroup(obsForSubmission, field, fields);
    return;
  }

  // new attachments will be processed later
  if (!hasRendering(field, 'file')) {
    addObsToList(obsForSubmission, field.meta.submission.newValue);
  }
  addObsToList(obsForSubmission, field.meta.submission.voidedValue);
}

function processObsGroup(obsForSubmission: OpenmrsObs[], groupField: FormField, fields: FormField[]) {
  if (groupField.meta.submission?.voidedValue) {
    addObsToList(obsForSubmission, groupField.meta.submission.voidedValue);
    return;
  }

  const obsGroup = constructObs(groupField, null);
  if (groupField.meta.initialValue?.omrsObject) {
    obsGroup.uuid = (groupField.meta.initialValue.omrsObject as OpenmrsResource).uuid;
  }

  groupField.questions.forEach((nestedField) => {
    // Hide logic and hydration update the flattened copy of a group member rather than the
    // copy held in `groupField.questions`, so visibility and stored obs are read from there
    const member = fields.find((field) => field.id === nestedField.id) ?? nestedField;
    if (isFieldHidden(member)) {
      voidStoredObs(obsGroup.groupMembers, member);
    } else if (member.type === 'obsGroup') {
      const nestedObsGroup: OpenmrsObs[] = [];
      processObsGroup(nestedObsGroup, member, fields);
      addObsToList(obsGroup.groupMembers, nestedObsGroup);
    } else if (hasSubmission(member)) {
      addObsToList(obsGroup.groupMembers, member.meta.submission.newValue);
      addObsToList(obsGroup.groupMembers, member.meta.submission.voidedValue);
    }
  });

  if (obsGroup.uuid && obsGroup.groupMembers.length) {
    keepUntouchedMembers(obsGroup, groupField.meta.initialValue.omrsObject as OpenmrsObs);
  }

  if (obsGroup.groupMembers?.length || obsGroup.voided) {
    addObsToList(obsForSubmission, obsGroup);
  }
}

/**
 * The REST API replaces a stored group's members with the ones submitted. When the server saves the group as a new
 * version, because one of its own fields changed (such as the formFieldPath of a repeat instance renumbered on reload),
 * that version holds only those, and every stored member not submitted is voided with the old version. Each one is
 * referenced by uuid so it is carried into the new version; when the group is not versioned, the references change
 * nothing.
 */
function keepUntouchedMembers(obsGroup: Partial<OpenmrsObs>, storedGroup: OpenmrsObs) {
  const submitted = new Set(obsGroup.groupMembers.map((member) => member.uuid).filter(Boolean));
  storedGroup.groupMembers
    ?.filter((member) => !member.voided && !submitted.has(member.uuid))
    .forEach((member) => obsGroup.groupMembers.push({ uuid: member.uuid }));
}

function voidStoredObs(obsList: Array<Partial<OpenmrsObs>>, field: FormField) {
  const storedObs = field.meta.initialValue?.omrsObject;
  if (!storedObs) {
    return;
  }
  const valuesArray = Array.isArray(storedObs) ? storedObs : [storedObs];
  addObsToList(
    obsList,
    valuesArray.map((obs) => voidObs(obs)),
  );
}

function prepareOrders(fields: FormField[]) {
  return fields
    .filter((field) => field.type === 'testOrder' && hasSubmission(field))
    .flatMap((field) =>
      isFieldHidden(field)
        ? [field.meta.submission.newValue ? undefined : field.meta.submission.voidedValue]
        : [field.meta.submission.newValue, field.meta.submission.voidedValue],
    )
    .filter((o) => o);
}

function addObsToList(obsList: Array<Partial<OpenmrsObs>>, obs: Partial<OpenmrsObs>) {
  if (!obs) {
    return;
  }
  if (Array.isArray(obs)) {
    obsList.push(...obs);
  } else {
    obsList.push(obs);
  }
}

function isFieldHidden(field: FormField) {
  return Boolean(field.isHidden || field.isParentHidden);
}

function hasSubmittableObs(field: FormField) {
  const {
    questionOptions: { isTransient },
    type,
  } = field;

  if (isTransient || !['obs', 'obsGroup'].includes(type) || field.meta.groupId) {
    return false;
  }
  if (isFieldHidden(field) && field.meta.initialValue?.omrsObject) {
    return true;
  }
  return !isFieldHidden(field) && (type === 'obsGroup' || hasSubmission(field));
}

export function inferInitialValueFromDefaultFieldValue(field: FormField) {
  if (field.questionOptions.rendering == 'toggle' && typeof field.questionOptions.defaultValue != 'boolean') {
    return field.questionOptions.defaultValue == ConceptTrue;
  }

  // validate default value
  const errors = DefaultValueValidator.validate(field, field.questionOptions.defaultValue);
  if (errors.length) {
    console.error(
      `Default value validation errors for field "${field.id}" with value "${field.questionOptions.defaultValue}":`,
      errors,
    );
    return null;
  }
  return field.questionOptions.defaultValue;
}

export async function hydrateRepeatField(
  field: FormField,
  encounter: OpenmrsEncounter,
  initialValues: Record<string, any>,
  context: FormProcessorContextProps,
): Promise<FormField[]> {
  let counter = 1;
  const { formFieldAdapters } = context;
  const unMappedGroups = encounter.obs.filter(
    (obs) =>
      obs.concept.uuid === field.questionOptions.concept &&
      obs.uuid != (field.meta.initialValue?.omrsObject as OpenmrsResource)?.uuid &&
      !assignedObsIds.includes(obs.uuid),
  );
  const unMappedOrders = encounter.orders.filter((order) => {
    const availableOrderables = field.questionOptions.answers?.map((answer) => answer.concept) || [];
    return availableOrderables.includes(order.concept?.uuid) && !assignedOrderIds.includes(order.uuid);
  });
  if (field.type === 'testOrder') {
    return Promise.all(
      unMappedOrders
        .filter((order) => !order.voided)
        .map(async (order) => {
          const clone = cloneRepeatField(field, order, counter++);
          initialValues[clone.id] = await formFieldAdapters[field.type].getInitialValue(
            clone,
            { orders: [order] } as any,
            context,
          );
          return clone;
        }),
    );
  }

  const unMappedDiagnoses = encounter.diagnoses.filter((diagnosis) => {
    return (
      !diagnosis.voided &&
      !assignedDiagnosesIds.includes(diagnosis?.diagnosis?.coded.uuid) &&
      diagnosis.formFieldPath.startsWith(`rfe-forms-${field.id}_`)
    );
  });

  if (field.type === 'diagnosis') {
    return Promise.all(
      unMappedDiagnoses.map(async (diagnosis) => {
        const idSuffix = parseInt(diagnosis.formFieldPath.split('_')[1]);
        const clone = cloneRepeatField(field, diagnosis, idSuffix);
        initialValues[clone.id] = await formFieldAdapters[field.type].getInitialValue(
          clone,
          { diagnoses: [diagnosis] } as any,
          context,
        );
        if (!assignedDiagnosesIds.includes(diagnosis.diagnosis.coded.uuid)) {
          assignedDiagnosesIds.push(diagnosis.diagnosis.coded.uuid);
        }

        return clone;
      }),
    );
  }
  // handle obs groups
  return Promise.all(
    unMappedGroups.map(async (group) => {
      const clone = cloneRepeatField(field, group, counter++);
      await Promise.all(
        clone.questions.map(async (childField) => {
          initialValues[childField.id] = await formFieldAdapters[field.type].getInitialValue(
            childField,
            { obs: [group] } as any,
            context,
          );
        }),
      );
      assignedObsIds.push(group.uuid);
      return [clone, ...clone.questions];
    }),
  ).then((results) => results.flat());
}

function prepareDiagnosis(fields: FormField[]) {
  const diagnoses = fields
    .filter((field) => field.type === 'diagnosis' && hasSubmission(field))
    .map((field) =>
      isFieldHidden(field)
        ? field.meta.submission.newValue
          ? undefined
          : field.meta.submission.voidedValue
        : field.meta.submission.newValue || field.meta.submission.voidedValue,
    )
    .filter((o) => o);

  return diagnoses;
}
