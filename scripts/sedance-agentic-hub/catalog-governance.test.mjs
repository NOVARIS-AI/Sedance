import test from "node:test";
import assert from "node:assert/strict";
import { searchCatalog, setCatalogApproval, isEntryApproved } from "./catalog-governance.mjs";

const entry = { id:"agency-agents:agent:frontend-developer", kind:"agent", source:"agency-agents", name:"Frontend Developer", description:"Build accessible web interfaces", slug:"frontend-developer", sourcePath:"design/frontend.md", contentSha256:"a".repeat(64), trust:"untrusted", enabled:false, reviewRequired:true };
const catalog = { schemaVersion:1, entries:[entry] };

test("search is case-insensitive and filters by kind/source", () => {
  assert.equal(searchCatalog(catalog,"ACCESSIBLE").length,1);
  assert.equal(searchCatalog(catalog,"frontend",{kind:"skill"}).length,0);
  assert.equal(searchCatalog(catalog,"frontend",{source:"agency-agents"}).length,1);
});
test("approval is explicit, reviewer-attributed and bound to content hash", () => {
  const state=setCatalogApproval({approvals:{}},entry,{action:"approve",reviewer:"maintainer",reason:"Reviewed prompt and scope",at:1000});
  assert.equal(isEntryApproved(entry,state),true);
  assert.equal(isEntryApproved({...entry,contentSha256:"b".repeat(64)},state),false);
});
test("disable revokes approval and malformed identities are rejected", () => {
  const approved=setCatalogApproval({approvals:{}},entry,{action:"approve",reviewer:"maintainer"});
  const disabled=setCatalogApproval(approved,entry,{action:"disable",reviewer:"maintainer",reason:"Needs re-review"});
  assert.equal(isEntryApproved(entry,disabled),false);
  assert.throws(()=>setCatalogApproval({}, {...entry,contentSha256:"bad"},{action:"approve",reviewer:"x"}));
  assert.throws(()=>setCatalogApproval({},entry,{action:"approve"}));
});
test("untrusted source metadata cannot self-approve", () => {
  assert.throws(()=>setCatalogApproval({}, {...entry,trust:"trusted"},{action:"approve",reviewer:"maintainer"}));
});
