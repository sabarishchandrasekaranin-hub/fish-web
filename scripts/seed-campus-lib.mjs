import { createCipheriv, createHash, randomBytes, scryptSync } from "node:crypto";
import { Prisma, PrismaClient } from "@prisma/client";
import mongoose from "mongoose";
import { isPostgresUrl } from "../src/lib/server/sqlite-url.mjs";
import { prepareRow } from "./sqlite-import-row.mjs";

function hashPwd(password) {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt$32768$8$1$${salt.toString("base64url")}$${derived.toString("base64url")}`;
}

function encJson(value, hexKey) {
  const key = Buffer.from(hexKey, "hex");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]).toString("base64url");
  return { ciphertext, iv: iv.toString("base64url"), authTag: cipher.getAuthTag().toString("base64url") };
}

function otpFp(otp, authSecret) {
  return createHash("sha256").update(`${authSecret}:${otp}`).digest("hex");
}

export async function seedCampusDatabase(sqliteUrl, encKeyHex, authSecret, options = {}) {
  if (!encKeyHex || !/^[a-f0-9]{64}$/i.test(encKeyHex) || !authSecret || authSecret.length < 32) {
    throw new Error("64-hex DATA_ENCRYPTION_KEY and 32+ char AUTH_SECRET are required.");
  }

  let ClientClass = PrismaClient;
  let dmmf = Prisma.dmmf;
  if (isPostgresUrl(sqliteUrl)) {
    const pgMod = await import("@fish-web/postgres-client");
    ClientClass = pgMod.PrismaClient;
    dmmf = pgMod.Prisma.dmmf;
  }

  const database = new ClientClass({ datasourceUrl: sqliteUrl });
  try {
    return await database.$transaction(async (transaction) => {
      for (const model of dmmf.datamodel.models) {
        const delegate = transaction[model.name.charAt(0).toLowerCase() + model.name.slice(1)];
        if (await delegate.count()) {
          if (options.ifEmpty) return { skipped: true, items: 0, claims: 0, accounts: 0 };
          throw new Error("Use an empty, dedicated database for demo data.");
        }
      }

      return writeDemoData(transaction, encKeyHex, authSecret, options);
    }, { timeout: 60000 });
  } finally {
    await database.$disconnect();
  }
}

function seedTable(transaction, tableName) {
  const model = Prisma.dmmf.datamodel.models.find((entry) => entry.dbName === tableName);
  if (!model) throw new Error(`Unknown demo table ${tableName}.`);
  const delegate = transaction[model.name.charAt(0).toLowerCase() + model.name.slice(1)];
  const prepare = (value) => prepareRow(model, { _id: new mongoose.Types.ObjectId(), ...value });
  return {
    insertOne: (value) => delegate.create({ data: prepare(value) }),
    insertMany: (values) => delegate.createMany({ data: values.map(prepare) }),
  };
}

async function writeDemoData(transaction, encKeyHex, authSecret, options = {}) {
  const disableDefaultCredentials = Boolean(options.disableDefaultCredentials);
  const categories = [
    "Electronics",
    "Keys and Access cards",
    "Wallet",
    "IDs and Documents",
    "Bags and Backpacks",
    "Clothing and Outerwear",
    "Books and Notes",
    "Bottles and Lunch boxes",
    "Sports and Lab gear",
    "Accessories and Other",
  ];
  const buildings = [
    "Main Library", "Science Block", "Student Center", "North Cafeteria", "Sports Complex",
    "Engineering Wing", "Auditorium", "West Hostels", "Admin Building", "Transit Hub",
  ];
  const now = new Date();
  await seedTable(transaction, "categories").insertMany(categories.map((name) => ({ name, active: true, createdAt: now, updatedAt: now })));
  await seedTable(transaction, "campus_locations").insertMany(buildings.map((name) => ({ name, active: true, createdAt: now, updatedAt: now })));

  const demoAccounts = [
    { name: "Maya Patel", email: "student@campus.edu", role: "student", department: "Computer Science", pass: "CampusStudent#2026" },
    { name: "Devon Chen", email: "student2@campus.edu", role: "student", department: "Design & Media", pass: "CampusStudent#2026" },
    { name: "Nadia Brooks", email: "staff@campus.edu", role: "staff", department: "Student Services Desk", pass: "CampusStaff#2026" },
    { name: "Rajesh Iyer", email: "verifier@campus.edu", role: "verifier", department: "Campus Security Verification", pass: "CampusVerify#2026" },
    { name: "Elena Morales", email: "manager@campus.edu", role: "manager", department: "Campus Operations", pass: "CampusManager#2026" },
    { name: "Alex Vance", email: "admin@campus.edu", role: "admin", department: "Information Security & Admin", pass: "CampusAdmin#2026" },
  ];

  const userIds = new Map();
  for (const acc of demoAccounts) {
    const _id = new mongoose.Types.ObjectId();
    userIds.set(acc.email, _id);
    await seedTable(transaction, "users").insertOne({
      _id,
      name: acc.name,
      email: acc.email,
      passwordHash: hashPwd(disableDefaultCredentials ? randomBytes(24).toString("base64url") : acc.pass),
      role: acc.role,
      department: acc.department,
      phone: null,
      disabledAt: disableDefaultCredentials ? now : null,
      twoFactorEnabled: false,
      twoFactorSecretEnc: null,
      lastLoginAt: new Date(now.getTime() - 3600_000),
      consentVersion: "DPDP-2026.1",
      consentAcceptedAt: new Date(now.getTime() - 20 * 86_400_000),
      isMinor: false,
      guardianEmail: null,
      guardianConsentAt: null,
      createdAt: new Date(now.getTime() - 20 * 86_400_000),
      updatedAt: now,
    });
    await seedTable(transaction, "consent_records").insertOne({
      userId: _id,
      email: acc.email,
      noticeVersion: "DPDP-2026.1",
      purposes: ["Report & match lost or found items", "Encrypted ownership verification", "Pickup & handover coordination"],
      isMinor: false,
      guardianEmail: null,
      guardianApproved: true,
      acceptedAt: new Date(now.getTime() - 20 * 86_400_000),
      withdrawnAt: null,
      createdAt: new Date(now.getTime() - 20 * 86_400_000),
      updatedAt: now,
    });
  }

  await seedTable(transaction, "retention_config").insertOne({
    key: "default",
    days: 180,
    sessionTimeoutMinutes: 480,
    weeklySummaryEnabled: true,
    weeklySummaryLastSentAt: new Date(now.getTime() - 5 * 86_400_000),
    updatedBy: userIds.get("admin@campus.edu"),
    createdAt: now,
    updatedAt: now,
  });

  const blueprints = [
    ["Space Gray MacBook Air 13-inch Sleeve", "Electronics", "found", "listed", "Apple", "Space Gray", "Main Library", "Quiet Reading Room Table 14", "Magnetic navy sleeve containing a USB-C dongle and matte MacBook sleeve sticker."],
    ["Apple MacBook Air Charger & Case", "Electronics", "lost", "match_suggested", "Apple", "Navy / Silver", "Main Library", "Second Floor Study Carrels", "Left near the window sockets after an evening thesis review."],
    ["Titanium Keyring with Hostel Access Fob", "Keys & Access Cards", "found", "listed", "Yale", "Silver / Teal", "West Hostels", "East Archway Bike Rack", "Five brass & steel keys clipped with a circular teal RFID disc."],
    ["Graphite AirPods Pro 2 Charging Case", "Electronics", "found", "claim_submitted", "Apple", "White", "Student Center", "Coffee Kiosk Booth 3", "Wireless charging case with a small protective carabiner clip."],
    ["Lost AirPods Pro Case with Olive Silicone Skin", "Electronics", "lost", "match_suggested", "Apple", "Olive / White", "Student Center", "Main Food Court Seating", "Olive matte silicone cover slipped out of jacket pocket during lunch."],
    ["Canvas Tote Bag with Physics Notebooks", "Bags & Backpacks", "found", "listed", "Muji", "Natural Cream", "Science Block", "Lecture Hall S-204", "Cream canvas tote carrying two spiral notebooks and graphing calculator."],
    ["Student ID Badge & Transit SmartCard Holder", "IDs & Cards", "found", "verifying", "CampusPrint", "Indigo", "Transit Hub", "Northbound Shuttle Bay 2", "Clear vertical badge sleeve attached to a woven indigo lanyard."],
    ["Espresso Leather Bifold Card Wallet", "Wallets", "found", "ready_for_pickup", "Fossil", "Brown", "North Cafeteria", "East Espresso Counter", "Compact stitched leather wallet recovered near condiment station."],
    ["Matte Cyan Insulated Water Flask", "Water Bottles", "found", "listed", "Hydro Flask", "Cyan", "Sports Complex", "Indoor Track Bench", "Wide-mouth 32oz flask with loop cap and silicone bottom boot."],
    ["Denim Bomber Jacket with Brass Zipper", "Outerwear", "found", "listed", "Levi's", "Indigo", "Auditorium", "Balcony Row G Seat 12", "Medium indigo denim bomber draped over balcony armrest after symphony."],
    ["Navy Hard-Shell Umbrella with Oak Handle", "Accessories", "found", "listed", "Blunt", "Navy", "Main Library", "Main Entry Umbrella Stand", "Compact windproof umbrella left drying beside reception glass door."],
    ["Linear Algebra Textbook & Ruled Binder", "Books & Notes", "found", "listed", "Springer", "Teal / White", "Engineering Wing", "Robotics Lab Workbench 5", "Yellow spiral annotation tabs along chapters 4 and 7."],
    ["Yonex Carbon Badminton Racket in Black Cover", "Lab & Sports Gear", "found", "listed", "Yonex", "Black / Lime", "Sports Complex", "Court 3 Bench", "Full zippered carry cover hanging on court boundary hook."],
    ["USB-C 100W GaN Fast Wall Charger & Cord", "Electronics", "lost", "listed", "Anker", "Black", "Engineering Wing", "Capstone Drafting Studio", "Braided 2m black cable wrapped with velcro strap."],
    ["Tortoise Shell Blue-Light Glasses in Hard Case", "Accessories", "found", "listed", "Warby Parker", "Amber", "Science Block", "Biochemistry Lab Prep Desk", "Hard clamshell fabric case spotted next to sink."],
    ["Black Cordura 24L Laptop Backpack", "Bags & Backpacks", "lost", "listed", "Peak Design", "Black", "Transit Hub", "Cycle Lockup Zone C", "Dropped off near locker bay during rain squall."],
    ["Brass Locker Combination Padlock & Gym Key", "Keys & Access Cards", "found", "listed", "Master Lock", "Brass", "Sports Complex", "Men Locker Corridor 2", "Key and brass lock handed directly to front desk attendant."],
    ["Samsung Galaxy Buds FE in Lavender Case", "Electronics", "lost", "listed", "Samsung", "Lavender", "Auditorium", "Green Room Backstage", "Misplaced after student film festival rehearsal."],
    ["Olive Quilted Puffer Vest Size Medium", "Outerwear", "found", "collected", "Uniqlo", "Olive", "North Cafeteria", "Patio Picnic Bench", "Lightweight quilted vest safely returned after claim approval."],
    ["Safety Goggles & Monogrammed Lab Coat", "Lab & Sports Gear", "found", "collected", "FisherSci", "White", "Science Block", "Organic Chem Wing Room 110", "Crisp cotton coat returned via OTP pickup verification."],
    ["Slate Gray Kanken Backpack with Enamel Pin", "Bags & Backpacks", "found", "collected", "Fjallraven", "Slate Gray", "Main Library", "Basement Archive Desk", "Returned cleanly after verifying inner sketchbook detail."],
    ["Blue Aluminum Kindle Paperwhite E-Reader", "Electronics", "found", "collected", "Amazon", "Denim Blue", "Student Center", "Second Floor Quiet Lounge", "Verified via lock screen passcode & home screen screenshot detail."],
    ["Coral Silicone Watch Strap & Smartwatch", "Electronics", "lost", "listed", "Garmin", "Coral", "Sports Complex", "400m Running Track Lane 6", "Wrist strap unclipped during evening sprint session."],
    ["Burgundy Silk Scarf with Fringed Hem", "Outerwear", "found", "listed", "Unbranded", "Burgundy", "Auditorium", "South Foyer Coat Check", "Folded neatly on velvet bench near coat check counter."],
    ["Silver TI-84 Plus CE Graphing Calculator", "Electronics", "found", "collected", "Texas Instruments", "Silver", "Engineering Wing", "Signals Lecture Room 302", "Owner verified engraved initials inside slide cover."],
    ["Emerald Leather Coin & Metro Card Pouch", "Wallets", "found", "listed", "Bellroy", "Emerald", "Admin Building", "Registrar Window 2", "Compact zip pouch found under queue stanchion."],
    ["University Press Organic Chemistry Notebook", "Books & Notes", "lost", "listed", "Moleskine", "Black", "Science Block", "Ground Floor Study Alcove", "Hardcover dotted notebook filled with reaction pathway diagrams."],
    ["Coral Travel Mug with Steel Flip Lid", "Water Bottles", "found", "listed", "Fellow", "Coral", "North Cafeteria", "Sandwich Line Table 8", "Ceramic-lined 12oz coffee tumbler handed to concierge."],
    ["Matte Black Polarized Wayfarer Sunglasses", "Accessories", "lost", "listed", "Ray-Ban", "Black", "West Hostels", "Quad Fountain Steps", "Left on stone ledge after afternoon club meetup."],
    ["Red Campus Bike U-Lock Key Set", "Keys & Access Cards", "lost", "listed", "Kryptonite", "Red / Steel", "Engineering Wing", "North Courtyard Racks", "Dual flat steel keys on bright red nylon loop."],
    ["Mechanical Keyboard 65% Travel Carrying Case", "Electronics", "lost", "listed", "Keychron", "Charcoal", "Main Library", "Group Study Pod B", "Hardshell zippered pouch for compact aluminum keyboard."],
    ["Stainless Steel French Press Travel Bottle", "Water Bottles", "lost", "listed", "Espro", "Brushed Steel", "Admin Building", "Graduate Advising Lounge", "16oz stainless press bottle with small alpine decal."],
    ["Tan Suede Cardholder with Transit Pass", "Wallets", "lost", "listed", "Coach", "Tan", "Student Center", "Bowling & Game Lounge", "Minimalist 4-slot tan suede holder missing after evening event."],
    ["Student Press Accreditation Lanyard & Keys", "IDs & Cards", "found", "listed", "CampusRadio", "Black / Gold", "Student Center", "Media Studio Edit Suite 2", "Gold badge reel with three studio access keys."],
    ["Mint Yoga Mat in Canvas Carrying Sling", "Lab & Sports Gear", "found", "listed", "Manduka", "Mint", "Sports Complex", "Studio B Dance Mirror", "Left rolled beside studio stereo rack."],
    ["Antique Keychain USB Flash Drive 128GB", "Electronics", "found", "listed", "SanDisk", "Bronze / Black", "Main Library", "Media Printing Station 4", "Left plugged into PC-04 terminal USB port."],
    ["Pastel Blue Corduroy Cap with Embroidered Wave", "Outerwear", "found", "listed", "Patagonia", "Pastel Blue", "North Cafeteria", "Rooftop Terrace Table", "Cleaned & held behind concierge shelf C-12."],
    ["Vintage Silver Chrono Wristwatch on Leather Band", "Accessories", "found", "listed", "Seiko", "Silver / Brown", "West Hostels", "Laundry Room A Counter", "Handed to hostel warden immediately after pickup."],
    ["Old Dorm Access Key & Silver Whistle Ring", "Keys & Access Cards", "found", "expired", "DormKey", "Silver", "West Hostels", "Old Annex Hallway", "Held beyond 180 days; awaiting disposal review committee."],
    ["Worn Charcoal Rain Umbrella (Retention Aged)", "Accessories", "found", "expired", "Totes", "Charcoal", "Transit Hub", "Shuttle Canopy B", "Retained past 195 days; candidate for campus reuse."],
  ];

  const itemsDocs = [];
  for (let i = 0; i < blueprints.length; i += 1) {
    const [title, category, kind, status, brand, color, building, spot, description] = blueprints[i];
    const _id = new mongoose.Types.ObjectId();
    const ageDays = status === "expired" ? 195 + i : (i % 18) + 1;
    const occurredAt = new Date(now.getTime() - ageDays * 86_400_000);
    const createdAt = new Date(occurredAt.getTime() + 3_600_000);
    const ownerEmail = i % 3 === 0 ? "student@campus.edu" : i % 3 === 1 ? "student2@campus.edu" : "staff@campus.edu";
    const ownerId = userIds.get(ownerEmail);
    const referenceCode = `LF-2026-${String(10401 + i)}`;
    const returnedAt = status === "collected" ? new Date(createdAt.getTime() + 36 * 3_600_000) : null;

    itemsDocs.push({
      _id,
      referenceCode,
      title,
      category,
      kind,
      status,
      brand,
      color,
      tags: status === "collected" ? ["verified", "completed"] : [kind, building.split(" ")[0].toLowerCase()],
      location: building,
      building,
      spot,
      occurredAt,
      approximateTime: i % 2 === 0 ? "Afternoon (13:00–16:00)" : "Morning (09:00–12:00)",
      description,
      condition: status === "expired" ? "Fair" : "Good",
      finderMode: kind === "found" ? (i % 4 === 0 ? "dropoff_code" : "handed_desk") : null,
      shelfCode: kind === "found" ? `SH-${building.slice(0, 2).toUpperCase()}-${String(10 + i)}` : null,
      imageId: null,
      createdBy: ownerId,
      assignedStaffId: i % 2 === 0 ? userIds.get("staff@campus.edu") : userIds.get("verifier@campus.edu"),
      approvedClaimId: null,
      custodyLocation: kind === "found" ? building : null,
      slaDueAt: new Date(createdAt.getTime() + 7 * 86_400_000),
      expiresAt: null,
      returnedAt,
      internalNotes: i % 5 === 0 ? [{ authorId: userIds.get("staff@campus.edu"), authorName: "Nadia Brooks", body: "Logged during daily vault audit and shelf-tagged.", createdAt }] : [],
      createdAt,
      updatedAt: returnedAt ?? createdAt,
    });

    const fact = encJson([`Distinguishing secret code VER-${100 + i} engraved inside compartment.`, `Color accent trim ${color} verified during intake.`], encKeyHex);
    await seedTable(transaction, "item_private_details").insertOne({
      itemId: _id,
      encryptedFacts: fact.ciphertext,
      iv: fact.iv,
      authTag: fact.authTag,
      createdAt,
      updatedAt: createdAt,
    });

    if (kind === "found") {
      await seedTable(transaction, "custody_records").insertOne({
        itemId: _id,
        action: status === "collected" ? "returned" : "received",
        location: building,
        actorId: userIds.get("staff@campus.edu"),
        handoverId: null,
        note: status === "collected" ? "Handover OTP confirmed & returned." : "Logged cleanly at campus desk.",
        createdAt: returnedAt ?? createdAt,
      });
    }
  }
  await seedTable(transaction, "items").insertMany(itemsDocs);

  // Create Match Suggestions between related lost & found seeded pairs
  const matchPairs = [
    [itemsDocs[0], itemsDocs[1], 84, ["Same category", "Same campus building", "Matching descriptors & keywords", "Matching brand"]],
    [itemsDocs[3], itemsDocs[4], 88, ["Same category", "Same campus building", "Matching descriptors & keywords", "Matching brand"]],
    [itemsDocs[13], itemsDocs[0], 44, ["Same category", "Reported within 3 days"]],
    [itemsDocs[22], itemsDocs[3], 36, ["Same category"]],
  ];
  for (const [a, b, score, reasons] of matchPairs) {
    const [firstId, secondId] = [a._id, b._id].sort((x, y) => x.toString().localeCompare(y.toString()));
    await seedTable(transaction, "match_suggestions").insertOne({
      itemId: firstId,
      matchItemId: secondId,
      score,
      reasons,
      state: "suggested",
      reviewerId: null,
      createdAt: now,
      updatedAt: now,
    });
  }

  // Create 15 Claims across diverse lifecycle states
  const foundItemsPool = itemsDocs.filter((it) => it.kind === "found");
  const claimStatuses = [
    "submitted", "submitted", "submitted",
    "under_review", "under_review",
    "verification_required", "verification_required",
    "approved", "approved",
    "handover_scheduled", "handover_scheduled",
    "completed", "completed", "completed",
    "rejected",
  ];
  for (let idx = 0; idx < 15; idx += 1) {
    const targetItem = foundItemsPool[idx % foundItemsPool.length];
    const cId = new mongoose.Types.ObjectId();
    const cStatus = claimStatuses[idx];
    const claimantEmail = idx % 2 === 0 ? "student@campus.edu" : "student2@campus.edu";
    const claimantId = userIds.get(claimantEmail);
    const createdAgeHours = idx < 4 ? 32 + idx * 4 : 6 + idx;
    const cCreated = new Date(now.getTime() - createdAgeHours * 3600_000);
    const approved = ["approved", "handover_scheduled", "completed"].includes(cStatus);

    await seedTable(transaction, "claims").insertOne({
      _id: cId,
      referenceCode: `CLM-2026-${String(20101 + idx)}`,
      itemId: targetItem._id,
      claimantId,
      status: cStatus,
      verificationScore: cStatus === "rejected" ? 18 : 74 + (idx % 20),
      reviewerId: cStatus === "submitted" ? null : userIds.get("verifier@campus.edu"),
      reviewNote: cStatus === "rejected" ? "Provided serial markings did not match vault log." : approved ? "Private compartment details confirmed." : null,
      reviewedAt: cStatus === "submitted" ? null : new Date(cCreated.getTime() + 7200_000),
      slaDueAt: new Date(cCreated.getTime() + 24 * 3600_000),
      tags: idx < 4 ? ["priority-sla"] : [],
      internalNotes: [],
      createdAt: cCreated,
      updatedAt: now,
    });

    const ans = encJson([`Distinctive code verified for ${targetItem.referenceCode}`, `Confirmed inner marking ${targetItem.color}`], encKeyHex);
    await seedTable(transaction, "claim_private_details").insertOne({
      claimId: cId,
      encryptedAnswers: ans.ciphertext,
      iv: ans.iv,
      authTag: ans.authTag,
      proofImageIds: [],
      createdAt: cCreated,
      updatedAt: now,
    });

    if (approved) {
      await transaction.item.update({ where: { id: targetItem._id.toHexString() }, data: { approvedClaimId: cId.toHexString() } });
    }

    if (cStatus === "handover_scheduled" || cStatus === "completed") {
      const otp = String(420100 + idx);
      const otpEnc = encJson(otp, encKeyHex);
      const hId = new mongoose.Types.ObjectId();
      await seedTable(transaction, "handovers").insertOne({
        _id: hId,
        claimId: cId,
        itemId: targetItem._id,
        claimantId,
        assignedSecurityId: userIds.get("verifier@campus.edu"),
        claimantAcknowledgedAt: cCreated,
        scheduledAt: new Date(now.getTime() + (cStatus === "handover_scheduled" ? 3600_000 : -3600_000)),
        custodyLocation: targetItem.building,
        qrToken: `QR-DEMO-${20101 + idx}`,
        otpHash: otpFp(otp, authSecret),
        otpCiphertext: otpEnc.ciphertext,
        otpIv: otpEnc.iv,
        otpAuthTag: otpEnc.authTag,
        otpExpiresAt: new Date(now.getTime() + 24 * 3600_000),
        status: cStatus === "completed" ? "completed" : "scheduled",
        confirmedBy: cStatus === "completed" ? userIds.get("verifier@campus.edu") : null,
        confirmedAt: cStatus === "completed" ? now : null,
        createdAt: cCreated,
        updatedAt: now,
      });
    }
  }

  // Notifications, Saved Alerts, Help Messages, Deletion Request & Initial Audit Trail
  await seedTable(transaction, "notifications").insertMany([
    {
      userId: userIds.get("student@campus.edu"),
      kind: "possible_match",
      message: `A possible match was found for your “Apple MacBook Air Charger & Case” near Main Library.`,
      href: `/items/${itemsDocs[0]._id.toString()}`,
      readAt: null,
      createdAt: now,
      updatedAt: now,
    },
    {
      userId: userIds.get("student@campus.edu"),
      kind: "handover_scheduled",
      message: "Pickup ready: View your 6-digit QR pass in My Dashboard.",
      href: "/dashboard",
      readAt: null,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await seedTable(transaction, "saved_alerts").insertMany([
    {
      userId: userIds.get("student@campus.edu"),
      email: "student@campus.edu",
      query: "MacBook",
      kind: "found",
      category: "Electronics",
      building: "Main Library",
      active: true,
      lastTriggeredAt: now,
      createdAt: now,
      updatedAt: now,
    },
    {
      userId: userIds.get("student2@campus.edu"),
      email: "student2@campus.edu",
      query: "Keys",
      kind: "found",
      category: "Keys & Access Cards",
      building: "",
      active: true,
      lastTriggeredAt: null,
      createdAt: now,
      updatedAt: now,
    },
  ]);

  await seedTable(transaction, "help_messages").insertMany([
    {
      referenceCode: "HLP-2026-30101",
      userId: userIds.get("student@campus.edu"),
      name: "Maya Patel",
      email: "student@campus.edu",
      category: "Missing Urgent Item",
      subject: "Passport inside lost slate backpack near Transit Hub",
      message: "Needed for upcoming conference travel on Friday. Please prioritize intake check at Shuttle Bay 2.",
      status: "in_progress",
      assignedTo: userIds.get("staff@campus.edu"),
      tags: ["urgent-id"],
      internalNotes: [{ authorId: userIds.get("staff@campus.edu"), authorName: "Nadia Brooks", body: "Checked Transit Hub guard booth; monitoring incoming evening shuttle log.", createdAt: now }],
      createdAt: new Date(now.getTime() - 5 * 3600_000),
      updatedAt: now,
    },
    {
      referenceCode: "HLP-2026-30102",
      userId: userIds.get("student2@campus.edu"),
      name: "Devon Chen",
      email: "student2@campus.edu",
      category: "Handover Schedule",
      subject: "Reschedule pickup slot at Student Center",
      message: "Have lab session until 16:30, requesting evening collection slot at Central Help Desk.",
      status: "open",
      assignedTo: null,
      tags: [],
      internalNotes: [],
      createdAt: new Date(now.getTime() - 2 * 3600_000),
      updatedAt: now,
    },
  ]);

  await seedTable(transaction, "deletion_requests").insertOne({
    userId: userIds.get("student2@campus.edu"),
    email: "student2@campus.edu",
    reason: "Finished semester internship; archive older personal contact details.",
    scope: "anonymize",
    status: "pending",
    reviewedBy: null,
    reviewedAt: null,
    completedAt: null,
    createdAt: new Date(now.getTime() - 12 * 3600_000),
    updatedAt: now,
  });

  await seedTable(transaction, "audit_entries").insertMany([
    {
      actorId: userIds.get("admin@campus.edu"),
      actorEmail: "admin@campus.edu",
      actorRole: "admin",
      action: "campus.seeded",
      targetType: "system",
      targetId: "seed-v1",
      reason: "Initial campus dataset seeded cleanly",
      metadata: { items: itemsDocs.length, claims: 15, accounts: demoAccounts.length },
      createdAt: now,
    },
    {
      actorId: userIds.get("verifier@campus.edu"),
      actorEmail: "verifier@campus.edu",
      actorRole: "verifier",
      action: "claim.approved",
      targetType: "claim",
      targetId: "CLM-2026-20108",
      reason: "Private engraving and inner sleeve marking confirmed",
      metadata: { score: 88 },
      createdAt: new Date(now.getTime() - 3600_000),
    },
  ]);

  return { items: itemsDocs.length, claims: 15, accounts: demoAccounts.length };
}
