
import "server-only";

import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { prisma } from "@/lib/prisma";

const scrypt = promisify(scryptCallback);

const COOKIE_NAME = "bbj_admin_session";
const SESSION_DURATION_SECONDS = 8 * 60 * 60;

function getTokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);

  return left.length === right.length && timingSafeEqual(left, right);
}

export async function verifyAdminPassword(
  password: string,
): Promise<boolean> {
  const storedHash = process.env.ADMIN_PASSWORD_HASH;

  if (!storedHash || !storedHash.startsWith("scrypt$")) {
    return false;
  }

  const [, salt, expectedHex] = storedHash.split("$");

  if (!salt || !expectedHex || !/^[a-f0-9]{128}$/i.test(expectedHex)) {
    return false;
  }

  const derived = (await scrypt(password, salt, 64)) as Buffer;

  return safeEqual(derived.toString("hex"), expectedHex);
}

export async function createAdminSession(): Promise<void> {
  const token = randomBytes(32).toString("base64url");
  const tokenHash = getTokenHash(token);
  const expiresAt = new Date(
    Date.now() + SESSION_DURATION_SECONDS * 1000,
  );

  await prisma.adminSession.create({
    data: {
      tokenHash,
      expiresAt,
    },
  });

  const cookieStore = await cookies();

  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_DURATION_SECONDS,
  });
}

export async function isAdminAuthenticated(): Promise<boolean> {
  try {
    const token = (await cookies()).get(COOKIE_NAME)?.value;

    if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
      return false;
    }

    const tokenHash = getTokenHash(token);

    const session = await prisma.adminSession.findUnique({
      where: { tokenHash },
      select: {
        expiresAt: true,
        revokedAt: true,
      },
    });

    if (!session || session.revokedAt !== null) {
      return false;
    }

    return session.expiresAt.getTime() > Date.now();
  } catch {
    // Fail closed if session verification or the database fails.
    return false;
  }
}

export async function destroyAdminSession(): Promise<void> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  try {
    if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
      await prisma.adminSession.updateMany({
        where: {
          tokenHash: getTokenHash(token),
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });
    }
  } finally {
    cookieStore.set(COOKIE_NAME, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "strict",
      path: "/",
      maxAge: 0,
    });
  }
}
