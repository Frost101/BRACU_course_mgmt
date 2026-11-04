import { toCsv } from '@/lib/csv';

export type CredentialRow = { studentCode: string; name: string; email: string | null; password: string };

/** Splits a list into parts of at most `size` (the service issues at most 10 passwords per call). */
export function chunkList<T>(values: readonly T[], size: number): T[][] {
  const parts: T[][] = [];
  for (let start = 0; start < values.length; start += size) parts.push(values.slice(start, start + size));
  return parts;
}

/** ID, Name, Email, Password, with a byte order mark so Excel reads the file as UTF-8. */
export function credentialsCsv(rows: readonly CredentialRow[]): string {
  return toCsv(
    [['ID', 'Name', 'Email', 'Password'], ...rows.map((row) => [row.studentCode, row.name, row.email ?? '', row.password])],
    { bom: true },
  );
}
