import test from "node:test";
import assert from "node:assert/strict";
import { reconcileMigration } from "../src/reconcile.mjs";

const sfmc = [
  { contactKey: "C1", email: "a@example.com", consent: "in", consentUpdatedAt: "2026-01-01T00:00:00Z" },
  { contactKey: "C2", email: "b@example.com", consent: "in", consentUpdatedAt: "2026-01-01T00:00:00Z" },
  { contactKey: "C2", email: "b@example.com", consent: "out", consentUpdatedAt: "2026-02-01T00:00:00Z" },
  { contactKey: "C3", email: "c@example.com", consent: "in", consentUpdatedAt: "2026-01-01T00:00:00Z" },
];
const aep = [
  { crmId: "C1", email: "a@example.com", consent: "in", consentUpdatedAt: "2026-01-15T00:00:00Z" },
  { crmId: "C2", email: "b@example.com", consent: "in", consentUpdatedAt: "2026-01-15T00:00:00Z" },
];

test("duplicate Contact Key is flagged and latest consent wins", () => {
  const r = reconcileMigration({ sfmcContacts: sfmc, aepProfiles: aep });
  assert.ok(r.findings.some((f) => f.type === "duplicate-contact-key" && f.key === "c2"));
  const c2 = r.decisions.find((d) => d.contactKey === "c2");
  assert.equal(c2.consent, "out"); // Feb opt-out beats Jan AEP opt-in
  assert.equal(c2.eligibleForAjo, false);
});

test("matched opted-in contact is eligible; unmatched is blocked with reason", () => {
  const r = reconcileMigration({ sfmcContacts: sfmc, aepProfiles: aep });
  assert.equal(r.decisions.find((d) => d.contactKey === "c1").eligibleForAjo, true);
  const c3 = r.decisions.find((d) => d.contactKey === "c3");
  assert.equal(c3.eligibleForAjo, false);
  assert.equal(c3.reason, "unmatched identity");
  assert.equal(r.summary.eligibleForAjo, 1);
});

test("identity split and collapse risk are detected", () => {
  const r = reconcileMigration({
    sfmcContacts: [],
    aepProfiles: [
      { crmId: "C9", email: "x@example.com" },
      { crmId: "C9", email: "y@example.com" },
      { crmId: "C10", email: "x@example.com" },
    ],
  });
  assert.ok(r.findings.some((f) => f.type === "identity-split"));
  assert.ok(r.findings.some((f) => f.type === "identity-collapse-risk"));
});

test("consent conflict resolves to the newest instruction", () => {
  const r = reconcileMigration({
    sfmcContacts: [{ contactKey: "C1", email: "a@example.com", consent: "out", consentUpdatedAt: "2026-01-01T00:00:00Z" }],
    aepProfiles: [{ crmId: "C1", email: "a@example.com", consent: "in", consentUpdatedAt: "2026-03-01T00:00:00Z" }],
  });
  assert.equal(r.decisions[0].consent, "in");
  assert.ok(r.findings.some((f) => f.type === "consent-conflict"));
});

test("in-flight profiles get an explicit action, never a silent restart", () => {
  const r = reconcileMigration({
    inFlight: [
      { contactKey: "C1", journey: "welcome", step: "wait", hasPendingSend: true },
      { contactKey: "C2", journey: "welcome", step: "entry" },
      { contactKey: "C3", journey: "welcome", step: "split" },
    ],
  });
  assert.deepEqual(
    r.inFlightDecisions.map((d) => d.action),
    ["finish-in-sfmc-or-suppress-duplicate", "re-enter-ajo", "map-to-ajo-equivalent-step"],
  );
});

test("empty input reconciles to zeroes", () => {
  const r = reconcileMigration();
  assert.equal(r.summary.sfmcContacts, 0);
  assert.equal(r.summary.eligibleForAjo, 0);
});
