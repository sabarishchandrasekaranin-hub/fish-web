import { loadUnifiedSubmissions } from "@/lib/server/submissions";
import { requirePermission } from "@/lib/server/auth";
import { connectDatabase } from "@/lib/server/db";
import { buildCsvBuffer, buildPdfBuffer, buildXlsxBuffer } from "@/lib/server/exports";
import { AuditEntry } from "@/lib/server/models";
import { HttpError, jsonError, writeAudit } from "@/lib/server/security";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const scope = url.searchParams.get("scope") ?? "submissions";
    const format = (url.searchParams.get("format") ?? "csv").toLowerCase();
    if (!["csv", "xlsx", "pdf"].includes(format)) {
      throw new HttpError(400, "Supported export formats are csv, xlsx, and pdf.");
    }

    if (scope === "audit") {
      const actor = await requirePermission("audit:export");
      await connectDatabase();
      const entries = await AuditEntry.find({}).sort({ createdAt: -1 }).limit(500).lean();
      const headers = ["Timestamp", "Actor Email", "Actor Role", "Action", "Target Type", "Target ID", "Reason"];
      const rows = entries.map((e) => [
        e.createdAt.toISOString(),
        e.actorEmail ?? "System",
        e.actorRole ?? "system",
        e.action,
        e.targetType,
        e.targetId ?? "",
        e.reason ?? "",
      ]);

      await writeAudit({ id: actor.id, email: actor.email, role: actor.role }, "audit.exported", "audit_entry", null, { format, rows: rows.length });

      if (format === "xlsx") {
        const buf = buildXlsxBuffer("Audit Log", headers, rows);
        return new Response(new Uint8Array(buf), {
          headers: {
            "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": 'attachment; filename="campus-audit-log.xlsx"',
          },
        });
      }
      if (format === "pdf") {
        const lines = rows.map((r) => `${r[0].slice(0, 19)} | ${r[2]} | ${r[3]} | ${r[4]}:${r[5]} ${r[6] ? `(${r[6]})` : ""}`);
        const buf = buildPdfBuffer("Campus Lost & Found - Audit Log", `Exported ${new Date().toISOString()} (${rows.length} entries)`, lines);
        return new Response(new Uint8Array(buf), {
          headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="campus-audit-log.pdf"' },
        });
      }
      const csv = buildCsvBuffer(headers, rows);
      return new Response(new Uint8Array(csv), {
        headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="campus-audit-log.csv"' },
      });
    }

    const actor = await requirePermission("submissions:export");
    await connectDatabase();
    const type = url.searchParams.get("type") ?? "";
    const status = url.searchParams.get("status") ?? "";
    const q = (url.searchParams.get("q") ?? "").trim();
    const list = await loadUnifiedSubmissions(actor.role, type, status, q);

    const headers = ["Ref Code", "Type", "Title", "Status", "Building", "Category", "Submitter", "Created At"];
    const rows = list.map((s) => [
      s.referenceCode,
      s.submissionType,
      s.title,
      s.status,
      s.building ?? "",
      s.category ?? "",
      s.submitterName,
      s.createdAt,
    ]);

    await writeAudit({ id: actor.id, email: actor.email, role: actor.role }, "submissions.exported", "inbox", null, {
      format,
      type: type || "all",
      rows: rows.length,
    });

    if (format === "xlsx") {
      const buf = buildXlsxBuffer("Submissions", headers, rows);
      return new Response(new Uint8Array(buf), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": 'attachment; filename="campus-submissions.xlsx"',
        },
      });
    }
    if (format === "pdf") {
      const lines = rows.map((r) => `${r[0]} | ${r[1]} | ${r[2]} | ${r[3]} | ${r[4]}`);
      const buf = buildPdfBuffer("Campus Lost & Found - Submissions Export", `Generated ${new Date().toISOString()} (${rows.length} records)`, lines);
      return new Response(new Uint8Array(buf), {
        headers: { "Content-Type": "application/pdf", "Content-Disposition": 'attachment; filename="campus-submissions.pdf"' },
      });
    }
    const csv = buildCsvBuffer(headers, rows);
    return new Response(new Uint8Array(csv), {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="campus-submissions.csv"' },
    });
  } catch (error) {
    return jsonError(error);
  }
}
