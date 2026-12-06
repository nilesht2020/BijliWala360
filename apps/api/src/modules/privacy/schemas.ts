import { Schema, type Types } from 'mongoose';
import {
  PRIVACY_REQUEST_CHANNELS,
  PRIVACY_REQUEST_STATUSES,
  PRIVACY_REQUEST_TYPES,
  USER_TYPES,
  type PrivacyRequestChannel,
  type PrivacyRequestStatus,
  type PrivacyRequestType,
  type UserType,
} from '@bijliwala/contracts';

/* ---------------------------------------------------------------- privacy_requests (DATABASE §15.15) */

export const PRIVACY_REQUEST_MODEL = 'PrivacyRequest';

export interface PrivacyRequestDoc {
  _id: Types.ObjectId;
  requestNo: string;
  type: PrivacyRequestType;
  status: PrivacyRequestStatus;
  channel: PrivacyRequestChannel;
  userId: Types.ObjectId;
  /** Snapshot taken when the request is raised; the account is anonymised on completion. */
  userName: string;
  userType: UserType;
  reason?: string;
  requestedBy: Types.ObjectId;
  dueBy: Date;
  decidedAt?: Date;
  decidedBy?: Types.ObjectId;
  decidedByName?: string;
  decisionNote?: string;
  summary?: Record<string, number>;
  version: number;
  createdAt: Date;
  updatedAt: Date;
}

export const privacyRequestSchema = new Schema<PrivacyRequestDoc>(
  {
    requestNo: { type: String, required: true },
    type: { type: String, enum: PRIVACY_REQUEST_TYPES, required: true },
    status: { type: String, enum: PRIVACY_REQUEST_STATUSES, required: true, default: 'PENDING' },
    channel: { type: String, enum: PRIVACY_REQUEST_CHANNELS, required: true },
    userId: { type: Schema.Types.ObjectId, required: true },
    userName: { type: String, required: true },
    userType: { type: String, enum: USER_TYPES, required: true },
    reason: String,
    requestedBy: { type: Schema.Types.ObjectId, required: true },
    dueBy: { type: Date, required: true },
    decidedAt: Date,
    decidedBy: Schema.Types.ObjectId,
    decidedByName: String,
    decisionNote: String,
    summary: { type: Schema.Types.Mixed },
    version: { type: Number, required: true, default: 0 },
  },
  { collection: 'privacy_requests', timestamps: true, versionKey: false },
);
privacyRequestSchema.index({ requestNo: 1 }, { unique: true });
privacyRequestSchema.index({ status: 1, dueBy: 1 });
privacyRequestSchema.index({ userId: 1, createdAt: -1 });
// One open request per person: a second submit while one waits is refused.
privacyRequestSchema.index(
  { userId: 1, type: 1 },
  { unique: true, partialFilterExpression: { status: 'PENDING' } },
);
