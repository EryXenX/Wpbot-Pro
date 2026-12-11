import { jidNumber } from "./utils.js";

export async function syncThreadsOnStart({ sock, goat, config, logger } = {}) {
  const result = { created: 0, refreshed: 0, skipped: 0, usersCreated: 0 };
  if (!config?.database?.autoSyncWhenStart) return { ...result, reason: "disabled" };
  if (!sock?.groupFetchAllParticipating || !goat?.threadsData || !goat?.store)
    return { ...result, reason: "unavailable" };

  let groups;
  try {
    groups = await sock.groupFetchAllParticipating();
  } catch (err) {
    logger?.warn?.({ err: String(err) }, "autoSyncWhenStart: group fetch failed");
    return { ...result, reason: "fetch-failed" };
  }

  const firstTimeOnly = config.database.autoRefreshThreadInfoFirstTime !== false;
  for (const [jid, meta] of Object.entries(groups || {})) {
    if (!jid.endsWith("@g.us") || !meta) continue;
    const existing = goat.store.data.threads[jid];
    if (existing && firstTimeOnly) {
      result.skipped++;
      continue;
    }
    const participants = meta.participants || [];
    const participantIDs = participants.map((p) => jidNumber(p.id)).filter(Boolean);
    await goat.threadsData.create(jid, {
      threadName: meta.subject || existing?.threadName || "",
      adminIDs: participants
        .filter((p) => p.admin === "admin" || p.admin === "superadmin")
        .map((p) => jidNumber(p.id))
        .filter(Boolean),
      participantIDs,
      members: participantIDs.map((userID) => ({
        userID,
        name: goat.store.data.users[userID]?.name || userID,
      })),
      isGroup: true,
    });
    if (existing) result.refreshed++;
    else result.created++;

    for (const userID of participantIDs) {
      if (!goat.store.data.users[userID]) {
        await goat.usersData.create(userID);
        result.usersCreated++;
      }
    }
  }
  goat.store.save();
  logger?.info?.(result, "autoSyncWhenStart done");
  return result;
}
