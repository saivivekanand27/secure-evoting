export type ReceiptStatus = 'PENDING_ANCHOR' | 'ANCHORED' | 'FINALIZED';

export type DeviceReceipt = {
  electionId: string;
  electionTitle: string;
  ballotReference: string;
  deviceSubmittedAt: string;
  status: ReceiptStatus;
};

const keyPrefix = 'evote:receipt:v1:';
const validStatus = new Set<ReceiptStatus>(['PENDING_ANCHOR', 'ANCHORED', 'FINALIZED']);

export function receiptStorageKey(userId: string, electionId: string): string {
  return `${keyPrefix}${userId}:${electionId}`;
}

function isDeviceReceipt(value: unknown): value is DeviceReceipt {
  if (typeof value !== 'object' || value === null) return false;
  const receipt = value as Partial<DeviceReceipt>;
  return typeof receipt.electionId === 'string' &&
    typeof receipt.electionTitle === 'string' &&
    typeof receipt.ballotReference === 'string' &&
    /^[a-f0-9]{64}$/.test(receipt.ballotReference) &&
    typeof receipt.deviceSubmittedAt === 'string' &&
    !Number.isNaN(Date.parse(receipt.deviceSubmittedAt)) &&
    typeof receipt.status === 'string' &&
    validStatus.has(receipt.status as ReceiptStatus);
}

export function saveDeviceReceipt(userId: string, receipt: DeviceReceipt): void {
  if (!isDeviceReceipt(receipt)) throw new Error('Invalid device receipt');
  window.localStorage.setItem(receiptStorageKey(userId, receipt.electionId), JSON.stringify(receipt));
}

export function readDeviceReceipt(userId: string, electionId: string): DeviceReceipt | null {
  const key = receiptStorageKey(userId, electionId);
  const raw = window.localStorage.getItem(key);
  if (raw === null) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isDeviceReceipt(parsed) && parsed.electionId === electionId) return parsed;
  } catch {
    // Corrupt local receipt data is not trusted or sent to the server.
  }
  window.localStorage.removeItem(key);
  return null;
}

export function listDeviceReceipts(userId: string): DeviceReceipt[] {
  const prefix = `${keyPrefix}${userId}:`;
  const receipts: DeviceReceipt[] = [];
  const keys = Array.from({ length: window.localStorage.length }, (_, index) =>
    window.localStorage.key(index),
  ).filter((key): key is string => Boolean(key?.startsWith(prefix)));
  for (const key of keys) {
    const electionId = key.slice(prefix.length);
    const receipt = readDeviceReceipt(userId, electionId);
    if (receipt) receipts.push(receipt);
  }
  return receipts.sort((left, right) => right.deviceSubmittedAt.localeCompare(left.deviceSubmittedAt));
}

export function updateDeviceReceiptStatus(
  userId: string,
  electionId: string,
  status: ReceiptStatus,
): void {
  const existing = readDeviceReceipt(userId, electionId);
  if (existing) saveDeviceReceipt(userId, { ...existing, status });
}
