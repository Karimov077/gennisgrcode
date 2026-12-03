const MAX_PROCESSED_UPDATES = 1000;
const processedUpdateIds = new Set<number>();

// Ephemeral in-memory statistics for the current warm serverless instance only.
const instanceStartedAt = new Date();
const sessionUserIds = new Set<number>();
let sessionGeneratedQrCount = 0;

export interface SessionStats {
  startedAt: string;
  sessionUsersCount: number;
  sessionQrCount: number;
  nodeVersion: string;
  isPersistentStorage: false;
}

export function markUpdateAsProcessed(updateId: number): boolean {
  if (processedUpdateIds.has(updateId)) {
    return false;
  }

  if (processedUpdateIds.size >= MAX_PROCESSED_UPDATES) {
    const oldestId = processedUpdateIds.values().next().value;
    if (oldestId !== undefined) {
      processedUpdateIds.delete(oldestId);
    }
  }

  processedUpdateIds.add(updateId);
  return true;
}

export function trackSessionUser(userId?: number): void {
  if (typeof userId === 'number' && Number.isSafeInteger(userId) && userId > 0) {
    sessionUserIds.add(userId);
  }
}

export function incrementGeneratedQrCount(): void {
  sessionGeneratedQrCount += 1;
}

export function getSessionStats(): SessionStats {
  return {
    startedAt: instanceStartedAt.toISOString(),
    sessionUsersCount: sessionUserIds.size,
    sessionQrCount: sessionGeneratedQrCount,
    nodeVersion: process.version,
    isPersistentStorage: false,
  };
}
