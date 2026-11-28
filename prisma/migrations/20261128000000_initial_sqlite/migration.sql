-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'student',
    "department" TEXT,
    "phone" TEXT,
    "disabledAt" DATETIME,
    "twoFactorEnabled" BOOLEAN NOT NULL DEFAULT false,
    "twoFactorSecretEnc" TEXT,
    "lastLoginAt" DATETIME,
    "consentVersion" TEXT DEFAULT 'DPDP-2026.1',
    "consentAcceptedAt" DATETIME,
    "isMinor" BOOLEAN NOT NULL DEFAULT false,
    "guardianEmail" TEXT,
    "guardianConsentAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "sessions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" DATETIME NOT NULL,
    "lastActivityAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "referenceCode" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'listed',
    "brand" TEXT,
    "color" TEXT,
    "tags" JSONB NOT NULL,
    "location" TEXT NOT NULL,
    "building" TEXT NOT NULL,
    "spot" TEXT,
    "occurredAt" DATETIME NOT NULL,
    "approximateTime" TEXT,
    "description" TEXT NOT NULL,
    "condition" TEXT,
    "finderMode" TEXT,
    "shelfCode" TEXT,
    "imageId" TEXT,
    "createdBy" TEXT NOT NULL,
    "assignedStaffId" TEXT,
    "approvedClaimId" TEXT,
    "custodyLocation" TEXT,
    "slaDueAt" DATETIME,
    "expiresAt" DATETIME,
    "returnedAt" DATETIME,
    "internalNotes" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "item_private_details" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "itemId" TEXT NOT NULL,
    "encryptedFacts" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "authTag" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "claims" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "referenceCode" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "claimantId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'submitted',
    "verificationScore" INTEGER NOT NULL DEFAULT 0,
    "reviewerId" TEXT,
    "reviewNote" TEXT,
    "reviewedAt" DATETIME,
    "slaDueAt" DATETIME,
    "tags" JSONB NOT NULL,
    "internalNotes" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "claim_private_details" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "claimId" TEXT NOT NULL,
    "encryptedAnswers" TEXT NOT NULL,
    "iv" TEXT NOT NULL,
    "authTag" TEXT NOT NULL,
    "proofImageIds" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "match_suggestions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "itemId" TEXT NOT NULL,
    "matchItemId" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "reasons" JSONB NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'suggested',
    "reviewerId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "images" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "assetId" TEXT NOT NULL,
    "filePath" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "contentType" TEXT NOT NULL DEFAULT 'image/webp',
    "bytes" INTEGER NOT NULL,
    "public" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "href" TEXT,
    "readAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "audit_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actorId" TEXT,
    "actorEmail" TEXT,
    "actorRole" TEXT,
    "action" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "targetId" TEXT,
    "reason" TEXT,
    "metadata" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "handovers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "claimId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "claimantId" TEXT NOT NULL,
    "assignedSecurityId" TEXT NOT NULL,
    "claimantAcknowledgedAt" DATETIME,
    "scheduledAt" DATETIME NOT NULL,
    "custodyLocation" TEXT NOT NULL,
    "qrToken" TEXT NOT NULL,
    "otpHash" TEXT NOT NULL,
    "otpCiphertext" TEXT NOT NULL,
    "otpIv" TEXT NOT NULL,
    "otpAuthTag" TEXT NOT NULL,
    "otpExpiresAt" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "confirmedBy" TEXT,
    "confirmedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "custody_records" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "itemId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "handoverId" TEXT,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "disposal_records" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "itemId" TEXT NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "approvals" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'requested',
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "categories" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "campus_locations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "retention_config" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL DEFAULT 'default',
    "days" INTEGER NOT NULL DEFAULT 180,
    "sessionTimeoutMinutes" INTEGER NOT NULL DEFAULT 480,
    "weeklySummaryEnabled" BOOLEAN NOT NULL DEFAULT true,
    "weeklySummaryLastSentAt" DATETIME,
    "updatedBy" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "saved_alerts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "query" TEXT NOT NULL DEFAULT '',
    "kind" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT '',
    "building" TEXT NOT NULL DEFAULT '',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "lastTriggeredAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "track_subscriptions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "referenceCode" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "help_messages" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "referenceCode" TEXT NOT NULL,
    "userId" TEXT,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "assignedTo" TEXT,
    "tags" JSONB NOT NULL,
    "internalNotes" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "consent_records" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "noticeVersion" TEXT NOT NULL,
    "purposes" JSONB NOT NULL,
    "isMinor" BOOLEAN NOT NULL DEFAULT false,
    "guardianEmail" TEXT,
    "guardianApproved" BOOLEAN NOT NULL DEFAULT true,
    "acceptedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawnAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "deletion_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'anonymize',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reviewedBy" TEXT,
    "reviewedAt" DATETIME,
    "completedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "rate_limit_buckets" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "bucketKey" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "resetAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "sessions_tokenHash_key" ON "sessions"("tokenHash");

-- CreateIndex
CREATE INDEX "sessions_userId_idx" ON "sessions"("userId");

-- CreateIndex
CREATE INDEX "sessions_expiresAt_idx" ON "sessions"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "items_referenceCode_key" ON "items"("referenceCode");

-- CreateIndex
CREATE INDEX "items_createdBy_idx" ON "items"("createdBy");

-- CreateIndex
CREATE INDEX "items_occurredAt_idx" ON "items"("occurredAt");

-- CreateIndex
CREATE INDEX "items_status_kind_category_building_occurredAt_idx" ON "items"("status", "kind", "category", "building", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "item_private_details_itemId_key" ON "item_private_details"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "claims_referenceCode_key" ON "claims"("referenceCode");

-- CreateIndex
CREATE INDEX "claims_claimantId_idx" ON "claims"("claimantId");

-- CreateIndex
CREATE INDEX "claims_itemId_claimantId_status_idx" ON "claims"("itemId", "claimantId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "claim_private_details_claimId_key" ON "claim_private_details"("claimId");

-- CreateIndex
CREATE INDEX "match_suggestions_matchItemId_idx" ON "match_suggestions"("matchItemId");

-- CreateIndex
CREATE UNIQUE INDEX "match_suggestions_itemId_matchItemId_key" ON "match_suggestions"("itemId", "matchItemId");

-- CreateIndex
CREATE UNIQUE INDEX "images_assetId_key" ON "images"("assetId");

-- CreateIndex
CREATE INDEX "notifications_userId_idx" ON "notifications"("userId");

-- CreateIndex
CREATE INDEX "audit_entries_createdAt_idx" ON "audit_entries"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "handovers_qrToken_key" ON "handovers"("qrToken");

-- CreateIndex
CREATE INDEX "handovers_itemId_idx" ON "handovers"("itemId");

-- CreateIndex
CREATE INDEX "handovers_assignedSecurityId_idx" ON "handovers"("assignedSecurityId");

-- CreateIndex
CREATE INDEX "custody_records_itemId_idx" ON "custody_records"("itemId");

-- CreateIndex
CREATE INDEX "disposal_records_itemId_idx" ON "disposal_records"("itemId");

-- CreateIndex
CREATE UNIQUE INDEX "categories_name_key" ON "categories"("name");

-- CreateIndex
CREATE UNIQUE INDEX "campus_locations_name_key" ON "campus_locations"("name");

-- CreateIndex
CREATE UNIQUE INDEX "retention_config_key_key" ON "retention_config"("key");

-- CreateIndex
CREATE INDEX "saved_alerts_userId_idx" ON "saved_alerts"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "track_subscriptions_referenceCode_email_key" ON "track_subscriptions"("referenceCode", "email");

-- CreateIndex
CREATE UNIQUE INDEX "help_messages_referenceCode_key" ON "help_messages"("referenceCode");

-- CreateIndex
CREATE INDEX "consent_records_userId_idx" ON "consent_records"("userId");

-- CreateIndex
CREATE INDEX "deletion_requests_userId_idx" ON "deletion_requests"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "rate_limit_buckets_bucketKey_key" ON "rate_limit_buckets"("bucketKey");

-- CreateIndex
CREATE INDEX "rate_limit_buckets_resetAt_idx" ON "rate_limit_buckets"("resetAt");


-- At most one uncompleted handover can own a claim.
CREATE UNIQUE INDEX "handovers_pending_claim_key" ON "handovers"("claimId") WHERE "status" = 'scheduled';

-- Only one live disposal request is allowed per item.
CREATE UNIQUE INDEX "disposals_pending_item_key" ON "disposal_records"("itemId") WHERE "status" IN ('requested', 'approved');

-- Search only public descriptors. Private proof is stored separately.
CREATE VIRTUAL TABLE "item_search" USING fts5(
  "id" UNINDEXED, "title", "description", "brand", "color", "spot", "referenceCode",
  tokenize = 'unicode61'
);
CREATE TRIGGER "item_search_insert" AFTER INSERT ON "items" BEGIN
  INSERT INTO "item_search" VALUES (new.id, new.title, new.description, new.brand, new.color, new.spot, new.referenceCode);
END;
CREATE TRIGGER "item_search_delete" AFTER DELETE ON "items" BEGIN
  DELETE FROM "item_search" WHERE id = old.id;
END;
CREATE TRIGGER "item_search_update" AFTER UPDATE OF "title", "description", "brand", "color", "spot", "referenceCode" ON "items" BEGIN
  DELETE FROM "item_search" WHERE id = old.id;
  INSERT INTO "item_search" VALUES (new.id, new.title, new.description, new.brand, new.color, new.spot, new.referenceCode);
END;
