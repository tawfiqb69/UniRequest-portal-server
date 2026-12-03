// Save one record in requestHistory. Records are insert-only:
// there is no update or delete route for them anywhere.
export const addHistory = async (db, { request, fromStatus, toStatus, remark, actor }) => {
  await db.collection("requestHistory").insertOne({
    requestId: String(request._id),
    requestNo: request.requestNo,
    fromStatus: fromStatus ?? null,
    toStatus,
    remark: remark || "",
    actorName: actor.name,
    actorEmail: actor.email,
    actorRole: actor.role,
    changedAt: new Date(),
  });
};