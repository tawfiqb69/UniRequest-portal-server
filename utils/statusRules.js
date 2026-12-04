import { REQUEST_STATUS } from "./constants.js";

// The status table from the assignment: current status -> statuses it may move to.
// Approved and rejected have an empty list, so they are final.
const ALLOWED_CHANGES = {
  [REQUEST_STATUS.SUBMITTED]: [REQUEST_STATUS.UNDER_REVIEW],
  [REQUEST_STATUS.UNDER_REVIEW]: [
    REQUEST_STATUS.APPROVED,
    REQUEST_STATUS.REJECTED,
  ],
  [REQUEST_STATUS.APPROVED]: [],
  [REQUEST_STATUS.REJECTED]: [],
};

// The two values a reviewer may send as "decision".
export const DECISION_STATUSES = [
  REQUEST_STATUS.APPROVED,
  REQUEST_STATUS.REJECTED,
];

// Is moving from one status to another allowed?
// Unknown or missing values are simply "not allowed".
export const isValidStatusChange = (fromStatus, toStatus) => {
  const allowed = ALLOWED_CHANGES[fromStatus];
  if (!allowed) return false;
  return allowed.includes(toStatus);
};

// Is this status final (can never change again)?
export const isFinalStatus = (status) => {
  const allowed = ALLOWED_CHANGES[status];
  return Array.isArray(allowed) && allowed.length === 0;
};

// Is the decision value one of 'approved' / 'rejected'?
export const isValidDecision = (decision) =>
  typeof decision === "string" && DECISION_STATUSES.includes(decision);