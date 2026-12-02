import { CheckCircle2, XCircle, AlertTriangle, Clock, Ban } from 'lucide-react';

export function StatusIndicator({ status }: { status: string }) {
  const s = status.trim();
  const isSuccess = ['Passed', 'Pass', 'Present', 'Active', 'Published', 'Closed', 'Fixed', 'Healthy', 'Success'].includes(s);
  const isDanger = ['Failed', 'Fail', 'Absent', 'Critical', 'P1', 'High', 'Reopened', 'Failure', 'Inactive'].includes(s);
  const isWarning = ['Retest Required', 'Retest', 'Late', 'Medium', 'P2', 'In Progress', 'Open', 'Attention Required', 'Pending'].includes(s);
  const isInfo = ['On Duty', 'Scheduled', 'Ongoing', 'New', 'Manual', 'Automated'].includes(s);

  let colorClass = 'text-slate-600 dark:text-slate-400';
  let Icon = Clock;

  if (isSuccess) {
    colorClass = 'text-emerald-700 dark:text-emerald-400';
    Icon = CheckCircle2;
  } else if (isDanger) {
    colorClass = 'text-red-700 dark:text-red-400';
    Icon = XCircle;
  } else if (isWarning) {
    colorClass = 'text-amber-700 dark:text-amber-400';
    Icon = AlertTriangle;
  } else if (s === 'Blocked') {
    colorClass = 'text-slate-600 dark:text-slate-400';
    Icon = Ban;
  } else if (isInfo) {
    colorClass = 'text-blue-700 dark:text-blue-400';
    Icon = Clock;
  }

  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium whitespace-nowrap ${colorClass}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{s}</span>
    </span>
  );
}
