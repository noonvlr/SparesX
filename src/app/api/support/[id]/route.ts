import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db/connect";
import { SupportRequest } from "@/lib/models/SupportRequest";
import { isAuthError, requireUser } from "@/lib/auth/requireUser";
import { ensureCaseNumber } from "@/lib/support/caseNumber";
import { serializePublicCase } from "@/lib/support/serialize";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireUser(req);
    if (isAuthError(auth)) return auth;

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ message: "Case not found" }, { status: 404 });
    }

    await connectDB();
    const ticket = await SupportRequest.findOne({
      _id: id,
      user: auth.id,
    }).lean();

    if (!ticket) {
      return NextResponse.json({ message: "Case not found" }, { status: 404 });
    }

    await ensureCaseNumber(ticket);
    return NextResponse.json(
      { ticket: serializePublicCase(ticket) },
      { status: 200 },
    );
  } catch (error) {
    console.error("[support/:id]", error);
    return NextResponse.json(
      { message: "Failed to load support case" },
      { status: 500 },
    );
  }
}

/** Reporter follow-up while the case is still open. */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireUser(req);
    if (isAuthError(auth)) return auth;

    const { id } = await params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return NextResponse.json({ message: "Case not found" }, { status: 404 });
    }

    const body = await req.json().catch(() => ({}));
    const message = String(body?.message || "").trim();
    if (message.length < 4) {
      return NextResponse.json(
        { message: "Write a short reply so support can continue." },
        { status: 400 },
      );
    }
    if (message.length > 4000) {
      return NextResponse.json(
        { message: "Reply is too long." },
        { status: 400 },
      );
    }

    await connectDB();
    const ticket = await SupportRequest.findOne({ _id: id, user: auth.id });
    if (!ticket) {
      return NextResponse.json({ message: "Case not found" }, { status: 404 });
    }
    if (ticket.status === "resolved" || ticket.status === "closed") {
      return NextResponse.json(
        { message: "This case is closed. Open a new request if you still need help." },
        { status: 400 },
      );
    }

    ticket.userFollowUps = [
      ...(ticket.userFollowUps || []),
      { body: message, createdAt: new Date() },
    ];
    ticket.adminUnread = true;
    ticket.userUnread = false;
    if (ticket.status === "waiting_user") {
      ticket.status = "in_progress";
    }
    ticket.audit = ticket.audit || [];
    ticket.audit.push({
      actorId: new mongoose.Types.ObjectId(auth.id),
      actorName: ticket.name,
      action: "user_reply",
      createdAt: new Date(),
    });
    await ticket.save();

    return NextResponse.json(
      { ticket: serializePublicCase(ticket.toObject()) },
      { status: 200 },
    );
  } catch (error) {
    console.error("[support/:id POST]", error);
    return NextResponse.json(
      { message: "Failed to send reply" },
      { status: 500 },
    );
  }
}
