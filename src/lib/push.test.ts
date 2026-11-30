import { test } from "node:test";
import assert from "node:assert/strict";
import { pushConfigured, pushMessage, sendPushToUsers } from "./push";

const names = ["SPARKZ_APNS_KEY_ID", "SPARKZ_APNS_TEAM_ID", "SPARKZ_APNS_PRIVATE_KEY", "SPARKZ_APNS_BUNDLE_ID", "SPARKZ_FCM_PROJECT_ID", "SPARKZ_FCM_CLIENT_EMAIL", "SPARKZ_FCM_PRIVATE_KEY"];
test("push remains off without provider credentials and does not send", async () => {
  const previous = Object.fromEntries(names.map((name) => [name, process.env[name]]));
  try {
    for (const name of names) delete process.env[name];
    assert.equal(pushConfigured(), false);
    assert.equal(pushConfigured("ios"), false);
    assert.equal(pushConfigured("android"), false);
    assert.deepEqual(pushMessage("spark_claimed", "Test Hearth"), { title: "A Spark was claimed", body: "A new Spark was claimed on Test Hearth." });
    await sendPushToUsers(["fid:1"], "spark_claimed", "Test Hearth", "/c/test");
  } finally {
    for (const name of names) { if (previous[name] === undefined) delete process.env[name]; else process.env[name] = previous[name]; }
  }
});
