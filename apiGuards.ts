import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { NextResponse } from "next/server";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** Returns the current session or throws a 401 ApiError. */
export async function requireUser() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    throw new ApiError("You must be logged in to do that.", 401);
  }
  return session.user;
}

/** Returns the current session or throws a 403 ApiError if not an admin. */
export async function requireAdmin() {
  const user = await requireUser();
  if (user.role !== "ADMIN") {
    throw new ApiError("You do not have permission to access this resource.", 403);
  }
  return user;
}

/**
 * Wraps a route handler so any ApiError (or unexpected error) becomes a
 * clean JSON response — no stack traces, no DB error internals ever reach
 * the client.
 */
export function withErrorHandling(
  handler: (req: Request, ctx: any) => Promise<NextResponse>
) {
  return async (req: Request, ctx: any) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      if (err instanceof ApiError) {
        return NextResponse.json({ error: err.message }, { status: err.status });
      }
      console.error("[API_ERROR]", err);
      return NextResponse.json(
        { error: "Something went wrong. Please try again shortly." },
        { status: 500 }
      );
    }
  };
}
