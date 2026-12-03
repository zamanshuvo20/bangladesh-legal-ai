import {
  addDoc,
  collection,
  deleteDoc,
  deleteField,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../../services/firebase';
import {
  INSTRUCTIONS_MAX_LENGTH,
  LOCATION_ADDRESS_MAX_LENGTH,
  LOCATION_NAME_MAX_LENGTH,
  PERSON_EMAIL_MAX_LENGTH,
  PERSON_NAME_MAX_LENGTH,
  PERSON_NOTES_MAX_LENGTH,
  PERSON_PHONE_MAX_LENGTH,
  PERSON_PLACE_NAME_MAX_LENGTH,
  PERSON_ROLE_MAX_LENGTH,
  PLACE_ADDRESS_MAX_LENGTH,
  PLACE_INSTRUCTIONS_MAX_LENGTH,
  PLACE_NAME_MAX_LENGTH,
  PLACE_NOTES_MAX_LENGTH,
  TITLE_MAX_LENGTH,
  VISIT_DISCUSSION_MAX_LENGTH,
  VISIT_NEXT_ACTION_MAX_LENGTH,
  VISIT_PERSON_NAME_MAX_LENGTH,
  VISIT_PERSON_ROLE_MAX_LENGTH,
  VISIT_PLACE_NAME_MAX_LENGTH,
  VISIT_PURPOSE_MAX_LENGTH,
  isValidIsoDateString,
  sanitizeDocumentList,
  validateActivityInput,
  validatePersonInput,
  validatePlaceInput,
  validateVisitInput,
} from './journeyUtils';
import {
  JOURNEY_ACTIVITY_TYPES,
  JOURNEY_PERSON_RELATIONS,
  JOURNEY_PLACE_TYPES,
  JOURNEY_PRIORITIES,
  JOURNEY_REMINDER_OFFSETS,
  JOURNEY_STATUSES,
  JOURNEY_VISIT_OUTCOMES,
  type CreateJourneyActivityInput,
  type CreateJourneyPersonInput,
  type CreateJourneyPlaceInput,
  type CreateJourneyVisitInput,
  type JourneyActivity,
  type JourneyActivityType,
  type JourneyPerson,
  type JourneyPersonRelation,
  type JourneyPlace,
  type JourneyPlaceType,
  type JourneyPriority,
  type JourneyStatus,
  type JourneyVisit,
  type JourneyVisitOutcome,
  type ReminderOffset,
  type UpdateJourneyActivityInput,
  type UpdateJourneyPersonInput,
  type UpdateJourneyPlaceInput,
  type UpdateJourneyVisitInput,
} from './types';

function journeyActivitiesCollectionPath(uid: string): string {
  return `users/${uid}/journeyActivities`;
}

function assertValidUid(uid: string, op: OperationType): string {
  const clean = typeof uid === 'string' ? uid.trim() : '';
  if (!clean || !/^[a-zA-Z0-9_\-]{1,128}$/.test(clean)) {
    handleFirestoreError(new Error('Invalid authenticated user UID.'), op, 'users');
  }
  return clean;
}

function assertValidActivityId(
  uid: string,
  activityId: string,
  op: OperationType
): string {
  const clean = typeof activityId === 'string' ? activityId.trim() : '';
  if (!clean || !/^[a-zA-Z0-9_\-]{1,128}$/.test(clean)) {
    handleFirestoreError(
      new Error('Invalid journey activity ID.'),
      op,
      `${journeyActivitiesCollectionPath(uid)}/${clean}`
    );
  }
  return clean;
}

function formatTimestampField(val: unknown): string | undefined {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return undefined;
}

export function mapJourneyActivityDoc(
  id: string,
  data: Record<string, unknown>
): JourneyActivity {
  const rawType = data.type as JourneyActivityType;
  const type: JourneyActivityType = JOURNEY_ACTIVITY_TYPES.includes(rawType)
    ? rawType
    : 'other';

  const rawPriority = data.priority as JourneyPriority;
  const priority: JourneyPriority = JOURNEY_PRIORITIES.includes(rawPriority)
    ? rawPriority
    : 'medium';

  const rawStatus = data.status as JourneyStatus;
  const status: JourneyStatus = JOURNEY_STATUSES.includes(rawStatus)
    ? rawStatus
    : 'planned';

  const rawTime = typeof data.time === 'string' ? data.time.trim() : '';
  const rawReminder = data.reminderOffset as ReminderOffset;
  const reminderOffset: ReminderOffset | undefined =
    JOURNEY_REMINDER_OFFSETS.includes(rawReminder) ? rawReminder : undefined;
  const rawLocName =
    typeof data.locationName === 'string' ? data.locationName.trim() : '';
  const rawLocAddr =
    typeof data.locationAddress === 'string' ? data.locationAddress.trim() : '';
  const rawPurpose =
    typeof data.visitPurpose === 'string' ? data.visitPurpose.trim() : '';
  const rawInstructions =
    typeof data.instructions === 'string' ? data.instructions.trim() : '';

  return {
    id,
    title: String(data.title ?? ''),
    description: String(data.description ?? ''),
    type,
    isGoal: Boolean(data.isGoal),
    date: String(data.date ?? ''),
    ...(rawTime ? { time: rawTime } : {}),
    ...(reminderOffset ? { reminderOffset } : {}),
    ...(rawLocName ? { locationName: rawLocName } : {}),
    ...(rawLocAddr ? { locationAddress: rawLocAddr } : {}),
    ...(rawPurpose ? { visitPurpose: rawPurpose } : {}),
    ...(rawInstructions ? { instructions: rawInstructions } : {}),
    priority,
    status,
    createdAt: formatTimestampField(data.createdAt),
    updatedAt: formatTimestampField(data.updatedAt),
  };
}

export function buildCreateActivityPayload(
  input: CreateJourneyActivityInput
): Record<string, unknown> {
  const validation = validateActivityInput(input, 'en');
  if (!validation.valid || !validation.normalized) {
    const firstMsg =
      Object.values(validation.errors).find(Boolean) ||
      'Invalid activity payload.';
    throw new Error(firstMsg);
  }

  return {
    ...validation.normalized,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function buildUpdateActivityPayload(
  updates: UpdateJourneyActivityInput
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.title !== undefined) {
    const cleanTitle = updates.title.trim();
    if (!cleanTitle || cleanTitle.length > TITLE_MAX_LENGTH) {
      throw new Error(
        `Title must be between 1 and ${TITLE_MAX_LENGTH} characters.`
      );
    }
    payload.title = cleanTitle;
  }

  if (updates.description !== undefined) {
    payload.description = updates.description.trim().slice(0, 2000);
  }

  if (updates.type !== undefined) {
    if (!JOURNEY_ACTIVITY_TYPES.includes(updates.type)) {
      throw new Error('Invalid activity type.');
    }
    payload.type = updates.type;
  }

  if (updates.isGoal !== undefined) {
    payload.isGoal = Boolean(updates.isGoal);
  }

  if (updates.date !== undefined) {
    const cleanDate = updates.date.trim();
    if (!isValidIsoDateString(cleanDate)) {
      throw new Error('Date must be a valid YYYY-MM-DD value.');
    }
    payload.date = cleanDate;
  }

  if (updates.priority !== undefined) {
    if (!JOURNEY_PRIORITIES.includes(updates.priority)) {
      throw new Error('Invalid priority.');
    }
    payload.priority = updates.priority;
  }

  if (updates.status !== undefined) {
    if (!JOURNEY_STATUSES.includes(updates.status)) {
      throw new Error('Invalid status.');
    }
    payload.status = updates.status;
  }

  if (updates.reminderOffset === null) {
    payload.reminderOffset = deleteField();
  } else if (updates.reminderOffset !== undefined) {
    if (!JOURNEY_REMINDER_OFFSETS.includes(updates.reminderOffset)) {
      throw new Error('Invalid reminder offset.');
    }
    payload.reminderOffset = updates.reminderOffset;
  }

  const applyOptionalString = (
    fieldName:
      | 'time'
      | 'locationName'
      | 'locationAddress'
      | 'visitPurpose'
      | 'instructions',
    rawValue: string | undefined,
    maxLen: number
  ) => {
    if (rawValue === undefined) return;
    const cleaned = rawValue.trim();
    if (!cleaned) {
      payload[fieldName] = deleteField();
      return;
    }
    if (
      fieldName === 'time' &&
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(cleaned)
    ) {
      throw new Error('Time must be in HH:mm format.');
    }
    payload[fieldName] = cleaned.slice(0, maxLen);
  };

  applyOptionalString('time', updates.time, 5);
  applyOptionalString(
    'locationName',
    updates.locationName,
    LOCATION_NAME_MAX_LENGTH
  );
  applyOptionalString(
    'locationAddress',
    updates.locationAddress,
    LOCATION_ADDRESS_MAX_LENGTH
  );
  applyOptionalString(
    'visitPurpose',
    updates.visitPurpose,
    VISIT_PURPOSE_MAX_LENGTH
  );
  applyOptionalString(
    'instructions',
    updates.instructions,
    INSTRUCTIONS_MAX_LENGTH
  );

  return payload;
}

/**
 * Plain Firestore service function: can be called directly by future adapters
 * (e.g., complaint letter or AI recommendation imports) without touching UI.
 */
export async function createActivity(
  uid: string,
  input: CreateJourneyActivityInput
): Promise<string> {
  const safeUid = assertValidUid(uid, OperationType.CREATE);
  const path = journeyActivitiesCollectionPath(safeUid);
  const payload = buildCreateActivityPayload(input);

  try {
    const colRef = collection(db, 'users', safeUid, 'journeyActivities');
    const created = await addDoc(colRef, payload);
    return created.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateActivity(
  uid: string,
  activityId: string,
  updates: UpdateJourneyActivityInput
): Promise<void> {
  const safeUid = assertValidUid(uid, OperationType.UPDATE);
  const safeId = assertValidActivityId(safeUid, activityId, OperationType.UPDATE);
  const path = `${journeyActivitiesCollectionPath(safeUid)}/${safeId}`;
  const payload = buildUpdateActivityPayload(updates);

  try {
    const docRef = doc(db, 'users', safeUid, 'journeyActivities', safeId);
    await updateDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteActivity(
  uid: string,
  activityId: string
): Promise<void> {
  const safeUid = assertValidUid(uid, OperationType.DELETE);
  const safeId = assertValidActivityId(safeUid, activityId, OperationType.DELETE);
  const path = `${journeyActivitiesCollectionPath(safeUid)}/${safeId}`;

  try {
    const docRef = doc(db, 'users', safeUid, 'journeyActivities', safeId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToActivities(
  uid: string,
  onData: (activities: JourneyActivity[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const safeUid = assertValidUid(uid, OperationType.LIST);
  const path = journeyActivitiesCollectionPath(safeUid);
  const q = query(
    collection(db, 'users', safeUid, 'journeyActivities'),
    orderBy('date', 'asc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapJourneyActivityDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrappedError) {
        onError(
          wrappedError instanceof Error
            ? wrappedError
            : new Error('Failed to load legal journey activities.')
        );
      }
    }
  );
}

// =============================================================================
// Phase 2: Places Service (users/{uid}/journeyPlaces)
// =============================================================================

function journeyPlacesCollectionPath(uid: string): string {
  return `users/${uid}/journeyPlaces`;
}

function assertValidPlaceId(
  uid: string,
  placeId: string,
  op: OperationType
): string {
  const clean = typeof placeId === 'string' ? placeId.trim() : '';
  if (!clean || !/^[a-zA-Z0-9_\-]{1,128}$/.test(clean)) {
    handleFirestoreError(
      new Error('Invalid journey place ID.'),
      op,
      `${journeyPlacesCollectionPath(uid)}/${clean}`
    );
  }
  return clean;
}

export function mapJourneyPlaceDoc(
  id: string,
  data: Record<string, unknown>
): JourneyPlace {
  const rawType = data.type as JourneyPlaceType;
  const type: JourneyPlaceType = JOURNEY_PLACE_TYPES.includes(rawType)
    ? rawType
    : 'other';

  const rawAddress =
    typeof data.address === 'string' ? data.address.trim() : '';
  const rawInstructions =
    typeof data.instructions === 'string' ? data.instructions.trim() : '';
  const rawNotes = typeof data.notes === 'string' ? data.notes.trim() : '';

  return {
    id,
    name: String(data.name ?? ''),
    type,
    ...(rawAddress ? { address: rawAddress } : {}),
    ...(rawInstructions ? { instructions: rawInstructions } : {}),
    ...(rawNotes ? { notes: rawNotes } : {}),
    createdAt: formatTimestampField(data.createdAt),
    updatedAt: formatTimestampField(data.updatedAt),
  };
}

export function buildCreatePlacePayload(
  input: CreateJourneyPlaceInput
): Record<string, unknown> {
  const validation = validatePlaceInput(input, 'en');
  if (!validation.valid || !validation.normalized) {
    const firstMsg =
      Object.values(validation.errors).find(Boolean) ||
      'Invalid place payload.';
    throw new Error(firstMsg);
  }

  return {
    ...validation.normalized,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function buildUpdatePlacePayload(
  updates: UpdateJourneyPlaceInput
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.name !== undefined) {
    const cleanName = updates.name.trim();
    if (!cleanName || cleanName.length > PLACE_NAME_MAX_LENGTH) {
      throw new Error(
        `Place name must be between 1 and ${PLACE_NAME_MAX_LENGTH} characters.`
      );
    }
    payload.name = cleanName;
  }

  if (updates.type !== undefined) {
    if (!JOURNEY_PLACE_TYPES.includes(updates.type)) {
      throw new Error('Invalid place type.');
    }
    payload.type = updates.type;
  }

  const applyOptional = (
    field: 'address' | 'instructions' | 'notes',
    raw: string | undefined,
    maxLen: number
  ) => {
    if (raw === undefined) return;
    const cleaned = raw.trim();
    if (!cleaned) {
      payload[field] = deleteField();
      return;
    }
    payload[field] = cleaned.slice(0, maxLen);
  };

  applyOptional('address', updates.address, PLACE_ADDRESS_MAX_LENGTH);
  applyOptional(
    'instructions',
    updates.instructions,
    PLACE_INSTRUCTIONS_MAX_LENGTH
  );
  applyOptional('notes', updates.notes, PLACE_NOTES_MAX_LENGTH);

  return payload;
}

/**
 * Plain Firestore service function: independent of UI for future adapters.
 */
export async function createPlace(
  uid: string,
  input: CreateJourneyPlaceInput
): Promise<string> {
  const safeUid = assertValidUid(uid, OperationType.CREATE);
  const path = journeyPlacesCollectionPath(safeUid);
  const payload = buildCreatePlacePayload(input);

  try {
    const colRef = collection(db, 'users', safeUid, 'journeyPlaces');
    const created = await addDoc(colRef, payload);
    return created.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePlace(
  uid: string,
  placeId: string,
  updates: UpdateJourneyPlaceInput
): Promise<void> {
  const safeUid = assertValidUid(uid, OperationType.UPDATE);
  const safeId = assertValidPlaceId(safeUid, placeId, OperationType.UPDATE);
  const path = `${journeyPlacesCollectionPath(safeUid)}/${safeId}`;
  const payload = buildUpdatePlacePayload(updates);

  try {
    const docRef = doc(db, 'users', safeUid, 'journeyPlaces', safeId);
    await updateDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePlace(uid: string, placeId: string): Promise<void> {
  const safeUid = assertValidUid(uid, OperationType.DELETE);
  const safeId = assertValidPlaceId(safeUid, placeId, OperationType.DELETE);
  const path = `${journeyPlacesCollectionPath(safeUid)}/${safeId}`;

  try {
    const docRef = doc(db, 'users', safeUid, 'journeyPlaces', safeId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToPlaces(
  uid: string,
  onData: (places: JourneyPlace[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const safeUid = assertValidUid(uid, OperationType.LIST);
  const path = journeyPlacesCollectionPath(safeUid);
  const q = query(
    collection(db, 'users', safeUid, 'journeyPlaces'),
    orderBy('name', 'asc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapJourneyPlaceDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrappedError) {
        onError(
          wrappedError instanceof Error
            ? wrappedError
            : new Error('Failed to load saved places.')
        );
      }
    }
  );
}

// =============================================================================
// Phase 2: Visit History Service (users/{uid}/journeyVisits)
// =============================================================================

function journeyVisitsCollectionPath(uid: string): string {
  return `users/${uid}/journeyVisits`;
}

function assertValidVisitId(
  uid: string,
  visitId: string,
  op: OperationType
): string {
  const clean = typeof visitId === 'string' ? visitId.trim() : '';
  if (!clean || !/^[a-zA-Z0-9_\-]{1,128}$/.test(clean)) {
    handleFirestoreError(
      new Error('Invalid journey visit ID.'),
      op,
      `${journeyVisitsCollectionPath(uid)}/${clean}`
    );
  }
  return clean;
}

export function mapJourneyVisitDoc(
  id: string,
  data: Record<string, unknown>
): JourneyVisit {
  const rawOutcome = data.outcome as JourneyVisitOutcome;
  const outcome: JourneyVisitOutcome = JOURNEY_VISIT_OUTCOMES.includes(
    rawOutcome
  )
    ? rawOutcome
    : 'completed';

  const rawPlaceId =
    typeof data.placeId === 'string' ? data.placeId.trim() : '';
  const rawActivityId =
    typeof data.activityId === 'string' ? data.activityId.trim() : '';
  const rawTime =
    typeof data.visitTime === 'string' ? data.visitTime.trim() : '';
  const rawPersonId =
    typeof data.personId === 'string' ? data.personId.trim() : '';
  const rawPersonMet =
    typeof data.personMet === 'string' ? data.personMet.trim() : '';
  const rawPersonRole =
    typeof data.personRole === 'string' ? data.personRole.trim() : '';
  const rawPurpose =
    typeof data.purpose === 'string' ? data.purpose.trim() : '';
  const rawDiscussion =
    typeof data.discussion === 'string' ? data.discussion.trim() : '';
  const rawNextAction =
    typeof data.nextAction === 'string' ? data.nextAction.trim() : '';

  return {
    id,
    ...(rawPlaceId ? { placeId: rawPlaceId } : {}),
    placeName: String(data.placeName ?? ''),
    ...(rawActivityId ? { activityId: rawActivityId } : {}),
    visitDate: String(data.visitDate ?? ''),
    ...(rawTime ? { visitTime: rawTime } : {}),
    ...(rawPersonId ? { personId: rawPersonId } : {}),
    ...(rawPersonMet ? { personMet: rawPersonMet } : {}),
    ...(rawPersonRole ? { personRole: rawPersonRole } : {}),
    ...(rawPurpose ? { purpose: rawPurpose } : {}),
    ...(rawDiscussion ? { discussion: rawDiscussion } : {}),
    documentsSubmitted: sanitizeDocumentList(data.documentsSubmitted),
    documentsReceived: sanitizeDocumentList(data.documentsReceived),
    ...(rawNextAction ? { nextAction: rawNextAction } : {}),
    outcome,
    createdAt: formatTimestampField(data.createdAt),
    updatedAt: formatTimestampField(data.updatedAt),
  };
}

export function buildCreateVisitPayload(
  input: CreateJourneyVisitInput
): Record<string, unknown> {
  const validation = validateVisitInput(input, 'en');
  if (!validation.valid || !validation.normalized) {
    const firstMsg =
      Object.values(validation.errors).find(Boolean) || 'Invalid visit payload.';
    throw new Error(firstMsg);
  }

  return {
    ...validation.normalized,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function buildUpdateVisitPayload(
  updates: UpdateJourneyVisitInput
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.placeName !== undefined) {
    const cleanPlaceName = updates.placeName.trim();
    if (!cleanPlaceName || cleanPlaceName.length > VISIT_PLACE_NAME_MAX_LENGTH) {
      throw new Error(
        `Place name must be between 1 and ${VISIT_PLACE_NAME_MAX_LENGTH} characters.`
      );
    }
    payload.placeName = cleanPlaceName;
  }

  if (updates.visitDate !== undefined) {
    const cleanDate = updates.visitDate.trim();
    if (!isValidIsoDateString(cleanDate)) {
      throw new Error('Visit date must be a valid YYYY-MM-DD value.');
    }
    payload.visitDate = cleanDate;
  }

  if (updates.outcome !== undefined) {
    if (!JOURNEY_VISIT_OUTCOMES.includes(updates.outcome)) {
      throw new Error('Invalid visit outcome.');
    }
    payload.outcome = updates.outcome;
  }

  if (updates.documentsSubmitted !== undefined) {
    payload.documentsSubmitted = sanitizeDocumentList(updates.documentsSubmitted);
  }
  if (updates.documentsReceived !== undefined) {
    payload.documentsReceived = sanitizeDocumentList(updates.documentsReceived);
  }

  const applyOptionalId = (
    field: 'placeId' | 'activityId' | 'personId',
    raw: string | undefined
  ) => {
    if (raw === undefined) return;
    const cleaned = raw.trim();
    if (!cleaned) {
      payload[field] = deleteField();
      return;
    }
    if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(cleaned)) {
      throw new Error(`Invalid ${field}.`);
    }
    payload[field] = cleaned;
  };

  applyOptionalId('placeId', updates.placeId);
  applyOptionalId('activityId', updates.activityId);
  applyOptionalId('personId', updates.personId);

  const applyOptionalString = (
    field:
      | 'visitTime'
      | 'personMet'
      | 'personRole'
      | 'purpose'
      | 'discussion'
      | 'nextAction',
    raw: string | undefined,
    maxLen: number
  ) => {
    if (raw === undefined) return;
    const cleaned = raw.trim();
    if (!cleaned) {
      payload[field] = deleteField();
      return;
    }
    if (
      field === 'visitTime' &&
      !/^([01]\d|2[0-3]):[0-5]\d$/.test(cleaned)
    ) {
      throw new Error('Visit time must be in HH:mm format.');
    }
    payload[field] = cleaned.slice(0, maxLen);
  };

  applyOptionalString('visitTime', updates.visitTime, 5);
  applyOptionalString(
    'personMet',
    updates.personMet,
    VISIT_PERSON_NAME_MAX_LENGTH
  );
  applyOptionalString(
    'personRole',
    updates.personRole,
    VISIT_PERSON_ROLE_MAX_LENGTH
  );
  applyOptionalString('purpose', updates.purpose, VISIT_PURPOSE_MAX_LENGTH);
  applyOptionalString(
    'discussion',
    updates.discussion,
    VISIT_DISCUSSION_MAX_LENGTH
  );
  applyOptionalString(
    'nextAction',
    updates.nextAction,
    VISIT_NEXT_ACTION_MAX_LENGTH
  );

  return payload;
}

/**
 * Plain Firestore service function: independent of UI for future adapters.
 */
export async function createVisit(
  uid: string,
  input: CreateJourneyVisitInput
): Promise<string> {
  const safeUid = assertValidUid(uid, OperationType.CREATE);
  const path = journeyVisitsCollectionPath(safeUid);
  const payload = buildCreateVisitPayload(input);

  try {
    const colRef = collection(db, 'users', safeUid, 'journeyVisits');
    const created = await addDoc(colRef, payload);
    return created.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVisit(
  uid: string,
  visitId: string,
  updates: UpdateJourneyVisitInput
): Promise<void> {
  const safeUid = assertValidUid(uid, OperationType.UPDATE);
  const safeId = assertValidVisitId(safeUid, visitId, OperationType.UPDATE);
  const path = `${journeyVisitsCollectionPath(safeUid)}/${safeId}`;
  const payload = buildUpdateVisitPayload(updates);

  try {
    const docRef = doc(db, 'users', safeUid, 'journeyVisits', safeId);
    await updateDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVisit(uid: string, visitId: string): Promise<void> {
  const safeUid = assertValidUid(uid, OperationType.DELETE);
  const safeId = assertValidVisitId(safeUid, visitId, OperationType.DELETE);
  const path = `${journeyVisitsCollectionPath(safeUid)}/${safeId}`;

  try {
    const docRef = doc(db, 'users', safeUid, 'journeyVisits', safeId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToVisits(
  uid: string,
  onData: (visits: JourneyVisit[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const safeUid = assertValidUid(uid, OperationType.LIST);
  const path = journeyVisitsCollectionPath(safeUid);
  const q = query(
    collection(db, 'users', safeUid, 'journeyVisits'),
    orderBy('visitDate', 'desc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapJourneyVisitDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrappedError) {
        onError(
          wrappedError instanceof Error
            ? wrappedError
            : new Error('Failed to load visit history.')
        );
      }
    }
  );
}

// =============================================================================
// Phase 3: People (Contacts) Service (users/{uid}/journeyPeople)
// =============================================================================

function journeyPeopleCollectionPath(uid: string): string {
  return `users/${uid}/journeyPeople`;
}

function assertValidPersonId(
  uid: string,
  personId: string,
  op: OperationType
): string {
  const clean = typeof personId === 'string' ? personId.trim() : '';
  if (!clean || !/^[a-zA-Z0-9_\-]{1,128}$/.test(clean)) {
    handleFirestoreError(
      new Error('Invalid journey person ID.'),
      op,
      `${journeyPeopleCollectionPath(uid)}/${clean}`
    );
  }
  return clean;
}

export function mapJourneyPersonDoc(
  id: string,
  data: Record<string, unknown>
): JourneyPerson {
  const rawRelation = data.relation as JourneyPersonRelation;
  const relation: JourneyPersonRelation = JOURNEY_PERSON_RELATIONS.includes(
    rawRelation
  )
    ? rawRelation
    : 'other';

  const rawRole = typeof data.role === 'string' ? data.role.trim() : '';
  const rawPlaceId =
    typeof data.placeId === 'string' ? data.placeId.trim() : '';
  const rawPlaceName =
    typeof data.placeName === 'string' ? data.placeName.trim() : '';
  const rawPhone = typeof data.phone === 'string' ? data.phone.trim() : '';
  const rawEmail = typeof data.email === 'string' ? data.email.trim() : '';
  const rawNotes = typeof data.notes === 'string' ? data.notes.trim() : '';

  return {
    id,
    name: String(data.name ?? ''),
    ...(rawRole ? { role: rawRole } : {}),
    relation,
    ...(rawPlaceId ? { placeId: rawPlaceId } : {}),
    ...(rawPlaceName ? { placeName: rawPlaceName } : {}),
    ...(rawPhone ? { phone: rawPhone } : {}),
    ...(rawEmail ? { email: rawEmail } : {}),
    ...(rawNotes ? { notes: rawNotes } : {}),
    createdAt: formatTimestampField(data.createdAt),
    updatedAt: formatTimestampField(data.updatedAt),
  };
}

export function buildCreatePersonPayload(
  input: CreateJourneyPersonInput
): Record<string, unknown> {
  const validation = validatePersonInput(input, 'en');
  if (!validation.valid || !validation.normalized) {
    const firstMsg =
      Object.values(validation.errors).find(Boolean) ||
      'Invalid person payload.';
    throw new Error(firstMsg);
  }

  return {
    ...validation.normalized,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

export function buildUpdatePersonPayload(
  updates: UpdateJourneyPersonInput
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (updates.name !== undefined) {
    const cleanName = updates.name.trim();
    if (!cleanName || cleanName.length > PERSON_NAME_MAX_LENGTH) {
      throw new Error(
        `Person name must be between 1 and ${PERSON_NAME_MAX_LENGTH} characters.`
      );
    }
    payload.name = cleanName;
  }

  if (updates.relation !== undefined) {
    if (!JOURNEY_PERSON_RELATIONS.includes(updates.relation)) {
      throw new Error('Invalid person relation.');
    }
    payload.relation = updates.relation;
  }

  if (updates.placeId !== undefined) {
    const cleanPlaceId = updates.placeId.trim();
    if (!cleanPlaceId) {
      payload.placeId = deleteField();
    } else if (!/^[a-zA-Z0-9_\-]{1,128}$/.test(cleanPlaceId)) {
      throw new Error('Invalid placeId.');
    } else {
      payload.placeId = cleanPlaceId;
    }
  }

  const applyOptionalString = (
    field: 'role' | 'placeName' | 'phone' | 'email' | 'notes',
    raw: string | undefined,
    maxLen: number
  ) => {
    if (raw === undefined) return;
    const cleaned = raw.trim();
    if (!cleaned) {
      payload[field] = deleteField();
      return;
    }
    if (
      field === 'email' &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)
    ) {
      throw new Error('Invalid email address.');
    }
    payload[field] = cleaned.slice(0, maxLen);
  };

  applyOptionalString('role', updates.role, PERSON_ROLE_MAX_LENGTH);
  applyOptionalString(
    'placeName',
    updates.placeName,
    PERSON_PLACE_NAME_MAX_LENGTH
  );
  applyOptionalString('phone', updates.phone, PERSON_PHONE_MAX_LENGTH);
  applyOptionalString('email', updates.email, PERSON_EMAIL_MAX_LENGTH);
  applyOptionalString('notes', updates.notes, PERSON_NOTES_MAX_LENGTH);

  return payload;
}

/**
 * Plain Firestore service function: independent of UI for future adapters.
 */
export async function createPerson(
  uid: string,
  input: CreateJourneyPersonInput
): Promise<string> {
  const safeUid = assertValidUid(uid, OperationType.CREATE);
  const path = journeyPeopleCollectionPath(safeUid);
  const payload = buildCreatePersonPayload(input);

  try {
    const colRef = collection(db, 'users', safeUid, 'journeyPeople');
    const created = await addDoc(colRef, payload);
    return created.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updatePerson(
  uid: string,
  personId: string,
  updates: UpdateJourneyPersonInput
): Promise<void> {
  const safeUid = assertValidUid(uid, OperationType.UPDATE);
  const safeId = assertValidPersonId(safeUid, personId, OperationType.UPDATE);
  const path = `${journeyPeopleCollectionPath(safeUid)}/${safeId}`;
  const payload = buildUpdatePersonPayload(updates);

  try {
    const docRef = doc(db, 'users', safeUid, 'journeyPeople', safeId);
    await updateDoc(docRef, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deletePerson(uid: string, personId: string): Promise<void> {
  const safeUid = assertValidUid(uid, OperationType.DELETE);
  const safeId = assertValidPersonId(safeUid, personId, OperationType.DELETE);
  const path = `${journeyPeopleCollectionPath(safeUid)}/${safeId}`;

  try {
    const docRef = doc(db, 'users', safeUid, 'journeyPeople', safeId);
    await deleteDoc(docRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeToPeople(
  uid: string,
  onData: (people: JourneyPerson[]) => void,
  onError: (error: Error) => void
): Unsubscribe {
  const safeUid = assertValidUid(uid, OperationType.LIST);
  const path = journeyPeopleCollectionPath(safeUid);
  const q = query(
    collection(db, 'users', safeUid, 'journeyPeople'),
    orderBy('name', 'asc')
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) =>
        mapJourneyPersonDoc(d.id, d.data() as Record<string, unknown>)
      );
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrappedError) {
        onError(
          wrappedError instanceof Error
            ? wrappedError
            : new Error('Failed to load contacts.')
        );
      }
    }
  );
}

