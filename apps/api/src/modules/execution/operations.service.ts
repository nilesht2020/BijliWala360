import { Injectable } from '@nestjs/common';
import { Types } from 'mongoose';
import type { DailyOpsRow, DailyOpsView, DailyState } from '@bijliwala/contracts';
import type { AuthUser } from '../../core/auth/auth.types';
import { isPlatformUser } from '../../core/auth/guards';
import { BusinessConfigService } from '../../core/business-config/business-config.service';
import { todayIn } from '../../core/database/query';
import { AssignmentsService } from '../allocation/assignments.service';
import { workingDates } from '../allocation/domain/schedule';
import { JobsService } from '../jobs/jobs.module';
import { AttendanceService } from './attendance.service';
import { localParts, minutesAfterStart } from './domain';
import { LeaveService } from './leave.service';

/**
 * Client daily operations view (FR-PRJ-04): for one date, every live assignment with its state —
 * present, late, checked out, absent, on leave or not yet due — plus totals, attendance waiting
 * for the company's approval and open replacement or cancellation requests.
 */
@Injectable()
export class OperationsService {
  constructor(
    private readonly assignments: AssignmentsService,
    private readonly attendance: AttendanceService,
    private readonly leave: LeaveService,
    private readonly jobs: JobsService,
    private readonly config: BusinessConfigService,
  ) {}

  async daily(user: AuthUser, q: { jobId?: string; date?: string }): Promise<DailyOpsView> {
    const date = q.date ?? todayIn();
    const scope = isPlatformUser(user) ? {} : (await this.assignments.scopeFor(user)).filter;
    const live = await this.assignments.liveCovering(date, {
      ...scope,
      ...(q.jobId ? { jobId: new Types.ObjectId(q.jobId) } : {}),
    });
    const ids = live.map((a) => a._id);
    const [records, onLeave, jobNos, grace, openRequests] = await Promise.all([
      this.attendance.recordsFor(ids, date),
      this.leave.onLeaveOn(
        live.map((a) => a.personId),
        date,
      ),
      this.jobs.docsByIds(
        [...new Set(live.map((a) => a.jobId.toHexString()))].map((i) => new Types.ObjectId(i)),
      ),
      this.config.get('attendance.noShowGraceMinutes'),
      this.assignments.openChangeRequestCount(ids),
    ]);
    const now = new Date();
    const rows: DailyOpsRow[] = live.map((a) => {
      const rec = records.get(a._id.toHexString());
      const job = jobNos.get(a.jobId.toHexString());
      let state: DailyState;
      if (!workingDates(a.schedule).includes(date)) state = 'NOT_SCHEDULED';
      else if (onLeave.has(a.personId.toHexString())) state = 'ON_LEAVE';
      else if (rec?.checkIn) state = rec.checkOut ? 'CHECKED_OUT' : rec.late ? 'LATE' : 'PRESENT';
      else if (rec?.noShow) state = 'ABSENT';
      else {
        const today = todayIn(a.schedule.timezone, now);
        const past = date < today;
        const overdue =
          date === today &&
          minutesAfterStart(date, a.schedule.shift, localParts(now, a.schedule.timezone)) > grace;
        state = past || overdue ? 'ABSENT' : 'NOT_YET_DUE';
      }
      return {
        assignmentId: a._id.toHexString(),
        assignmentNo: a.assignmentNo,
        jobId: a.jobId.toHexString(),
        jobNo: job?.jobNo ?? '',
        personName: a.assigneeName,
        ...(job?.positions.find((p) => p._id.equals(a.positionId))
          ? { positionTitle: job.positions.find((p) => p._id.equals(a.positionId))?.title }
          : {}),
        shift: a.schedule.shift,
        state,
        ...(rec ? { attendanceId: rec._id.toHexString() } : {}),
        ...(rec?.checkIn
          ? {
              checkInAt: new Date(rec.checkIn.at).toISOString(),
              outsideGeofence: rec.checkIn.outsideGeofence,
            }
          : {}),
        ...(rec?.checkOut ? { checkOutAt: new Date(rec.checkOut.at).toISOString() } : {}),
        ...(rec?.companyReview ? { review: rec.companyReview.status } : {}),
      };
    });
    rows.sort((x, y) => x.jobNo.localeCompare(y.jobNo) || x.personName.localeCompare(y.personName));
    const count = (...s: DailyState[]) => rows.filter((r) => s.includes(r.state)).length;
    return {
      date,
      totals: {
        assigned: rows.filter((r) => r.state !== 'NOT_SCHEDULED').length,
        present: count('PRESENT', 'LATE', 'CHECKED_OUT'),
        late: rows.filter((r) => r.state !== 'NOT_SCHEDULED' && records.get(r.assignmentId)?.late).length,
        absent: count('ABSENT'),
        onLeave: count('ON_LEAVE'),
        notYetDue: count('NOT_YET_DUE'),
        pendingApproval: rows.filter((r) => r.checkInAt && !r.review).length,
        disputed: rows.filter((r) => r.review === 'DISPUTED').length,
        replacementRequests: openRequests,
      },
      rows,
    };
  }
}
