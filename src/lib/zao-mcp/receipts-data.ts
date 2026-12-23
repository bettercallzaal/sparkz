// The canonical receipt bytes, keyed by "<contribution_id>/<sha256>". Each value is the
// exact UTF-8 text the chat tool and /proof/<id>/<sha256>/raw both serve; the key's sha256
// must equal the sha256 of the value (a test checks it). A changed record is a NEW entry with
// a new digest that names the old one in "supersedes"; an entry is never edited.
//
// Only receipts listed in allowlist.ts are ever opened. Real poidh submissions are not
// added here until Zaal clears each one in his own words.
export const RECEIPTS: Readonly<Record<string, string>> = {
  "fixture-zoostr-logo-0/1861f86b7f500b10f4d944362f1f0090752b56751083b5cbd85623be0b682b6e":
    '{"evidence_status":"SOURCE_REPORTED","hearth":"zoostr","id":"fixture-zoostr-logo-0","label":"fixture proof","revision":1,"schema":"sparkz.contribution_receipt.v0","settlement":"NOT_EVALUATED","source":{"bounty_id":"582","chain":"base","kind":"poidh_bounty","url":"https://poidh.xyz/base/bounty/1568"},"supersedes":null,"type":"fixture","what":"Fixture: a sample entry for the Zoostr logo bounty. Not a real submission.","when":"2026-11-25"}',
  // Real record (ORD-1233): the accepted poidh claim for the Zoostr logo bounty, read onchain.
  // Only onchain-read facts and the claim image hash; nothing the contributor declared.
  "poidh-base-582-4675-zoostr-logo/ea9f2c6f9e45cc3af9808b5e97eda7ddfb448aeee589bedb350f9a53635bcdf9":
    '{"artifact":{"media_type":"image/png","sha256":"9616feddb79cec83c2dd66fd0433cf679ef9dcd94d378312f1288c2eb2a484b3","width_px":1024},"declared_fields":"none","evidence_status":"ONCHAIN_READ","hearth":"zoostr","id":"poidh-base-582-4675-zoostr-logo","label":"onchain read","onchain":{"accepted_at":"2026-12-03T13:19:27Z","block":65567961,"event":"ClaimAccepted","tx_hash_hex":"b2307d1a7225b8c861d872ef6424f760c717978cbec01d35739cc9fe6cd67c4b"},"revision":1,"schema":"sparkz.contribution_receipt.v0","settlement":"NOT_EVALUATED","source":{"bounty_id":"582","chain":"base","chain_id":8453,"claim_id":"4675","contract":"PoidhV3","kind":"poidh_claim","site_bounty_id":"1568","site_claim_id":"9991","url":"https://poidh.xyz/base/bounty/1568"},"supersedes":null,"supersession":"A changed record is a new entry that names this digest in supersedes. This entry is never edited.","type":"poidh_claim_accepted","what":"The accepted claim for the Zoostr logo bounty on poidh, read from Base. This records that the claim was accepted onchain and the hash of the claim image. It says nothing about payout or settlement.","when":"2026-12-03"}',
};
