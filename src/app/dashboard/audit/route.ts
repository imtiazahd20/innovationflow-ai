import { NextResponse, type NextRequest } from "next/server";

// The audit log moved into Governance. Old links keep working.
export function GET(request: NextRequest) {
  const to = new URL("/dashboard/governance/audit", request.url);
  to.search = request.nextUrl.search;
  return NextResponse.redirect(to);
}
