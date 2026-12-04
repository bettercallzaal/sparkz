import { test } from "node:test";
import assert from "node:assert/strict";
import { activityLabels } from "./activity";
import { maskBacker } from "./sanitize";

// The Backers tab on the public Hearth page labels each backer with maskBacker. The owner
// feed ("New on your Hearths") and the owner Backers list must show the same label for the
// same backer, and a Farcaster name must not appear where the public page hides it.
test("a Farcaster backer shows the same label in the owner views as on the public Hearth", async () => {
  const labels = await activityLabels(["fid:19640"]);
  assert.equal(labels.get("fid:19640"), maskBacker("fid:19640"));
  assert.equal(labels.get("fid:19640"), "a supporter");
});

test("owner views keep a handle as given and hide wallets and emails, like the public page", async () => {
  const ids = ["@zaal", "0x7234c36a71ec237c2ae7698e8916e0735001e9af", "someone@example.com"];
  const labels = await activityLabels(ids);
  for (const id of ids) assert.equal(labels.get(id), maskBacker(id));
});
