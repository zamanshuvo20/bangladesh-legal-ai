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
  TITLE_MAX_LENGTH,
  VISIT_PURPOSE_MAX_LENGTH,
  isValidIsoDateString,
  validateActivityInput,
} from './journeyUtils';
import {
  JOURNEY_ACTIVITY_TYPES,
  JOURNEY_PRIORITIES,
  JOURNEY_STATUSES,
  type CreateJourneyActivityInput,
  type JourneyActivity,
  type JourneyActivityType,
  type JourneyPriority,
  type JourneyStatus,
  type UpdateJourneyActivityInput,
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
