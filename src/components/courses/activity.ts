// Client-safe pure helpers: readable labels and one-line summaries for audit rows.

const LABELS: Record<string, string> = {
  'course.create': 'Course created',
  'course.settings': 'Settings changed',
  'course.archive': 'Course archived',
  'course.unarchive': 'Course unarchived',
  'roster.import': 'Roster imported',
  'roster.add': 'Student added',
  'roster.edit': 'Student edited',
  'roster.remove': 'Student removed',
  'roster.withdraw': 'Student withdrawn',
  'credentials.issue': 'Passwords issued',
  'credentials.email': 'Credentials emailed',
  'attendance.save': 'Attendance saved',
  'marks.save': 'Marks saved',
};

function sentenceCase(text: string): string {
  const spaced = text.replace(/[._-]+/g, ' ').trim();
  return spaced === '' ? 'Activity' : spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** 'marks.save' gives 'Marks saved'. Unknown actions fall back to the action text in sentence case. */
export function activityLabel(action: string): string {
  const known = LABELS[action];
  if (known !== undefined) return known;
  const [area, verb] = action.split('.');
  if (area !== undefined && verb !== undefined) return sentenceCase(`${area} ${verb}`);
  return sentenceCase(action);
}

const MAX_LENGTH = 110;

function scalar(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() === '' ? null : value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return null;
}

function clip(text: string): string {
  const one = text.replace(/\s+/g, ' ').trim();
  return one.length > MAX_LENGTH ? `${one.slice(0, MAX_LENGTH - 3).trimEnd()}...` : one;
}

/** One line from an audit summary: JSON objects become "key value" pairs, arrays a count, text is trimmed. */
export function activitySummary(summary: string, action?: string): string {
  const text = summary.trim();
  if (text === '') return '';
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(text);
      if (Array.isArray(parsed)) return `${parsed.length} ${parsed.length === 1 ? 'change' : 'changes'}`;
      if (typeof parsed === 'object' && parsed !== null) {
        if (action === 'course.create') {
          const counts = ['students', 'components', 'items', 'sessions'].flatMap((key) => {
            const value: unknown = Reflect.get(parsed, key);
            return typeof value === 'number' && value > 0 ? [`${value} ${key}`] : [];
          });
          return counts.length > 0 ? counts.join(', ') : 'Empty course';
        }
        const parts: string[] = [];
        for (const [key, value] of Object.entries(parsed)) {
          const shown = scalar(value);
          if (shown !== null) parts.push(`${key.replace(/([A-Z])/g, ' $1').toLowerCase()} ${shown}`);
        }
        return clip(parts.slice(0, 4).join(', '));
      }
    } catch {
      // Not JSON after all: fall through to the plain text.
    }
  }
  return clip(text);
}
