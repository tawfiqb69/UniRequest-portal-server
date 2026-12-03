// Make the next readable request number, like URP-2026-0001.
// We have no counter collection, so we look at the latest number of this year and add 1.
export const generateRequestNo = async (db) => {
  const year = new Date().getFullYear();
  const prefix = `URP-${year}-`;

  const latest = await db
    .collection("requests")
    .find({ requestNo: { $regex: `^${prefix}` } })
    .sort({ requestNo: -1 })
    .limit(1)
    .toArray();

  let nextNumber = 1;
  if (latest.length > 0) {
    nextNumber = Number(latest[0].requestNo.slice(prefix.length)) + 1;
  }

  return `${prefix}${String(nextNumber).padStart(4, "0")}`;
};