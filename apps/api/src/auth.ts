import { SignJWT, jwtVerify } from "jose";
import type { FastifyRequest } from "fastify";

const secret = () => new TextEncoder().encode(process.env.JWT_SECRET ?? "");

export interface Session {
  userId: string;
  workspaceId: string;
  role: string;
}

export async function signSession(s: Session): Promise<string> {
  if (!process.env.JWT_SECRET) throw new Error("JWT_SECRET is not set");
  return new SignJWT({ ...s }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("7d").sign(secret());
}

export async function verifySession(token: string | undefined): Promise<Session | null> {
  if (!token || !process.env.JWT_SECRET) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return { userId: String(payload.userId), workspaceId: String(payload.workspaceId), role: String(payload.role) };
  } catch {
    return null;
  }
}

export function bearer(req: FastifyRequest): string | undefined {
  const h = req.headers.authorization;
  return h?.startsWith("Bearer ") ? h.slice(7) : undefined;
}
