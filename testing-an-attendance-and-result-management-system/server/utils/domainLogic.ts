export interface GradeResult {
  grade: string;
  gradePoint: number;
  resultStatus: 'Pass' | 'Fail';
}

export function calculateAttendancePercentage(presentClasses: number, conductedClasses: number): number {
  if (conductedClasses <= 0 || presentClasses < 0) return 0;
  const boundedPresent = Math.min(presentClasses, conductedClasses);
  return Number(((boundedPresent / conductedClasses) * 100).toFixed(2));
}

export function isAttendanceShortage(percentage: number, minThreshold = 75): boolean {
  return percentage < minThreshold;
}

export function calculateGradeAndPoint(percentage: number, passingPct = 40): GradeResult {
  if (percentage < passingPct) {
    return { grade: 'F', gradePoint: 0, resultStatus: 'Fail' };
  }
  if (percentage >= 90) return { grade: 'O', gradePoint: 10, resultStatus: 'Pass' };
  if (percentage >= 80) return { grade: 'A+', gradePoint: 9, resultStatus: 'Pass' };
  if (percentage >= 70) return { grade: 'A', gradePoint: 8, resultStatus: 'Pass' };
  if (percentage >= 60) return { grade: 'B+', gradePoint: 7, resultStatus: 'Pass' };
  if (percentage >= 50) return { grade: 'B', gradePoint: 6, resultStatus: 'Pass' };
  return { grade: 'C', gradePoint: 5, resultStatus: 'Pass' };
}

export function calculateResultMetrics(params: {
  internal: number;
  external: number;
  assignment: number;
  practical: number;
  maxInternal?: number;
  maxExternal?: number;
  maxAssignment?: number;
  maxPractical?: number;
  passingPct?: number;
}) {
  const {
    internal,
    external,
    assignment,
    practical,
    maxInternal = 30,
    maxExternal = 50,
    maxAssignment = 10,
    maxPractical = 10,
    passingPct = 40,
  } = params;

  if (internal < 0 || external < 0 || assignment < 0 || practical < 0) {
    throw new Error('Negative marks are not permitted.');
  }
  if (internal > maxInternal) {
    throw new Error(`Internal marks (${internal}) exceed maximum (${maxInternal}).`);
  }
  if (external > maxExternal) {
    throw new Error(`External marks (${external}) exceed maximum (${maxExternal}).`);
  }
  if (assignment > maxAssignment) {
    throw new Error(`Assignment marks (${assignment}) exceed maximum (${maxAssignment}).`);
  }
  if (practical > maxPractical) {
    throw new Error(`Practical marks (${practical}) exceed maximum (${maxPractical}).`);
  }

  const maxTotal = maxInternal + maxExternal + maxAssignment + maxPractical;
  const totalMarks = Number((internal + external + assignment + practical).toFixed(2));
  const percentage = maxTotal > 0 ? Number(((totalMarks / maxTotal) * 100).toFixed(2)) : 0;
  const { grade, gradePoint, resultStatus } = calculateGradeAndPoint(percentage, passingPct);

  return {
    totalMarks,
    maxMarks: maxTotal,
    percentage,
    grade,
    gradePoint,
    resultStatus,
  };
}

export function calculateSGPA(items: Array<{ credits: number; gradePoint: number }>): number {
  const totalCredits = items.reduce((acc, item) => acc + item.credits, 0);
  if (totalCredits <= 0) return 0;
  const weighted = items.reduce((acc, item) => acc + item.credits * item.gradePoint, 0);
  return Number((weighted / totalCredits).toFixed(2));
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const parsed = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.toISOString().slice(0, 10) === dateStr;
}

export function sanitizePlainText(input: string): string {
  return input
    .replace(/[<>]/g, '')
    .trim();
}
