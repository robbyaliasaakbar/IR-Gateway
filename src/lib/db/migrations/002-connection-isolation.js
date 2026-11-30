import { parseJson, stringifyJson } from "../helpers/jsonCol.js";
import {
  deriveUniqueAccountTag,
  validateAccountTagInput,
} from "../../../shared/utils/accountIsolation.js";

const migration = {
  version: 2,
  name: "connection-isolation-clean-reset",
  up(db) {
    const table = db.get(
      `SELECT name FROM sqlite_master WHERE type='table' AND name='providerConnections'`,
    );
    if (!table) return;

    const rows = db.all(
      `SELECT id, provider, name, email, data FROM providerConnections ORDER BY COALESCE(priority, 999999) ASC, createdAt ASC`,
    );
    if (!rows || rows.length === 0) return;

    const seenByProvider = new Map();
    for (const row of rows) {
      const provider = row.provider || "";
      if (!seenByProvider.has(provider)) seenByProvider.set(provider, []);
      const existingList = seenByProvider.get(provider);

      const data = parseJson(row.data, {});
      const checkedTag = validateAccountTagInput(data.accountTag);
      const tagTaken = checkedTag.ok && existingList.some(
        (c) => c.accountTag.toLowerCase() === checkedTag.value.toLowerCase(),
      );

      const accountTag = checkedTag.ok && !tagTaken
        ? checkedTag.value
        : deriveUniqueAccountTag(
            {
              preferredTag: data.accountTag,
              name: row.name,
              email: row.email,
              displayName: data.displayName,
            },
            existingList,
            row.id,
          );

      const nextData = {
        ...data,
        accountTag,
        isolated: true,
        allowedModels: [],
      };

      db.run(`UPDATE providerConnections SET data = ? WHERE id = ?`, [
        stringifyJson(nextData),
        row.id,
      ]);

      existingList.push({ id: row.id, accountTag });
    }
  },
};

export default migration;
