/** Errors the user can see. `code` maps to an i18n key under `errors.`. */
export type AppErrorCode =
  | 'activeRunExists'
  | 'budgetInvalid'
  | 'storeMissing'
  | 'runNotActive'
  | 'runNotFound'
  | 'emptyRun'
  | 'itemInvalid'
  | 'backupInvalid'
  | 'backupNewerVersion'
  | 'fileUnavailable'
  | 'goalInvalid'
  | 'listInvalid'
  | 'featureLocked'
  | 'sizeInvalid'
  | 'monthlyInvalid'
  | 'receiptUnreadable'
  | 'needsInstalledApp'
  | 'permissionDenied'
  | 'signedIn'
  | 'syncFailed'
  | 'syncNotConfigured'
  | 'offline'
  | 'emailInvalid'
  | 'codeInvalid'
  | 'signInFailed'
  | 'signInCancelled'
  | 'inviteInvalid'
  | 'householdFailed'
  | 'unknown';

export class AppError extends Error {
  constructor(
    readonly code: AppErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = 'AppError';
  }
}

export function errorCode(error: unknown): AppErrorCode {
  return error instanceof AppError ? error.code : 'unknown';
}
