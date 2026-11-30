export type ConcurrentRecordType = 'animal' | 'handling';

export class ConcurrencyConflictError extends Error {
  constructor(
    public readonly recordType: ConcurrentRecordType,
    public readonly recordId: string,
    public readonly operationId?: string,
  ) {
    super('Este registro foi alterado em outra sessão.');
    this.name = 'ConcurrencyConflictError';
  }
}
