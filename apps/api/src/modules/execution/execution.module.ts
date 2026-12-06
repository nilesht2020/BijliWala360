import { Injectable, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AllocationModule } from '../allocation/allocation.module';
import { CompaniesModule } from '../companies/companies.module';
import { DocumentsModule } from '../documents/documents.module';
import { JobsModule } from '../jobs/jobs.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UsersModule } from '../users/users.module';
import { AttendanceService } from './attendance.service';
import { ComplaintsService } from './complaints.service';
import {
  AdminExecutionController,
  AttendanceController,
  ComplaintsController,
  LeaveController,
} from './execution.controllers';
import { LeaveService } from './leave.service';
import { OperationsService } from './operations.service';
import { PerformanceService } from './performance.service';
import {
  ATTENDANCE_MODEL,
  attendanceSchema,
  COMPLAINT_MODEL,
  complaintSchema,
  LEAVE_MODEL,
  leaveSchema,
  PERFORMANCE_MODEL,
  performanceSchema,
  RATING_MODEL,
  ratingSchema,
} from './schemas';

/** Scheduled work of the execution phase, run by the background worker. */
@Injectable()
export class ExecutionJobs {
  constructor(
    private readonly attendance: AttendanceService,
    private readonly complaints: ComplaintsService,
    private readonly performance: PerformanceService,
  ) {}

  /** FR-ATT-06 */
  sweepNoShows(): Promise<number> {
    return this.attendance.sweepNoShows();
  }

  /** Requirement doc §9: duty reminder the evening before. */
  sendDutyReminders(): Promise<number> {
    return this.attendance.sendDutyReminders();
  }

  /** FR-CMPL-02 */
  escalateComplaints(): Promise<number> {
    return this.complaints.escalateDue();
  }

  /** FR-PERF-02 */
  recomputePerformance(): Promise<number> {
    return this.performance.recomputeAll();
  }
}

/**
 * Execution (DEVELOPMENT_PLAN Phase 6): attendance, complaints, ratings and performance, leave and
 * the client's daily operations view. Depends on Allocation; Allocation reads `leave_requests`
 * directly (ProviderDirectory.onLeave) to keep the dependency one way.
 */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ATTENDANCE_MODEL, schema: attendanceSchema },
      { name: COMPLAINT_MODEL, schema: complaintSchema },
      { name: RATING_MODEL, schema: ratingSchema },
      { name: PERFORMANCE_MODEL, schema: performanceSchema },
      { name: LEAVE_MODEL, schema: leaveSchema },
    ]),
    UsersModule,
    DocumentsModule,
    CompaniesModule,
    JobsModule,
    NotificationsModule,
    AllocationModule,
  ],
  controllers: [AttendanceController, ComplaintsController, LeaveController, AdminExecutionController],
  providers: [
    AttendanceService,
    ComplaintsService,
    LeaveService,
    OperationsService,
    PerformanceService,
    ExecutionJobs,
  ],
  exports: [AttendanceService, ExecutionJobs],
})
export class ExecutionModule {}
