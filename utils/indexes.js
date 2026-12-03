let indexesReady = false;

// Create the indexes once. createIndex does nothing if they already exist.
export const ensureRequestIndexes = async (db) => {
  if (indexesReady) return;

  await db.collection("requests").createIndex({ requestNo: 1 }, { unique: true });
  await db.collection("requests").createIndex({ studentEmail: 1 });
  await db.collection("requests").createIndex({ status: 1 });
  await db.collection("requests").createIndex({ categoryId: 1 });
  await db.collection("requestHistory").createIndex({ requestId: 1 });

  indexesReady = true;
};