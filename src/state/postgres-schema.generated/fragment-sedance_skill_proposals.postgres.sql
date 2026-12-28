-- Generated runtime DDL; the owner supplies search_path and the transaction.

CREATE TABLE "sedance_skill_proposals" (
  "proposal_id" text COLLATE "C" NOT NULL,
  "owner_id" text COLLATE "C" NOT NULL,
  "state" text COLLATE "C" NOT NULL,
  "version" bigint NOT NULL,
  "proposal_json" text COLLATE "C" NOT NULL,
  "created_at_ms" bigint NOT NULL,
  "updated_at_ms" bigint NOT NULL,
  PRIMARY KEY ("proposal_id"),
  CHECK (("state" IN ('proposed', 'in_review', 'tested', 'approved', 'active', 'rejected', 'revoked'))),
  CHECK (("version" >= 0))
);

CREATE INDEX "idx_sedance_skill_proposals_owner_state" ON "sedance_skill_proposals" (("owner_id") ASC, ("state") ASC, ("updated_at_ms") ASC);
