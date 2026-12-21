import {
  ChangePasswordRequestSchema,
  LogInRequestSchema,
  RegisterRequestSchema,
  RequestPasswordResetRequestSchema,
  ResendVerificationRequestSchema,
  ResetPasswordRequestSchema,
  UpdateAboutMeRequestSchema,
  UpdateNameRequestSchema,
  VerifyEmailRequestSchema,
  type AboutMe,
  type ApiError,
  type Health,
  type Session,
  type User,
} from "@repo/contracts";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import type { Accounts } from "./accounts.ts";
import type { Db } from "./db.ts";
import type { PasswordReset } from "./password-reset.ts";
import type { Verification } from "./verification.ts";

export interface AppDeps {
  db: Db;
  accounts: Accounts;
  verification: Verification;
  /**
   * Password reset links (specs/product/password-reset.md). Without it the
   * password reset routes are not there.
   */
  passwordReset?: PasswordReset;
  /** Origins allowed by CORS (specs/product/web-access.md). */
  webOrigins: readonly string[];
}

/**
 * Builds the HTTP app without starting a server, so tests can call
 * `app.request()` directly and the entry point (server.ts) stays tiny.
 * Dependencies come in as parameters, so tests can pass fakes.
 */
export function createApp({
  db,
  accounts,
  verification,
  passwordReset,
  webOrigins,
}: AppDeps): Hono {
  const app = new Hono();
  const healthy: Health = { status: "ok", app: "api" };

  // CORS: only the web app origins we were given (web-access.md). An
  // unknown origin gets no Access-Control-Allow-Origin header.
  app.use(
    "*",
    cors({
      origin: (origin) => (webOrigins.includes(origin) ? origin : null),
      allowMethods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
      allowHeaders: ["content-type", "authorization"],
    }),
  );

  // Liveness: the process is up. Never touches dependencies.
  app.get("/health", (c) => c.json(healthy));

  // Readiness: the api can do real work, because its database answers.
  app.get("/ready", async (c) => {
    if (await db.isReachable()) {
      return c.json(healthy);
    }
    return c.json(
      {
        code: "not_ready",
        message: "The database is not reachable.",
      } satisfies ApiError,
      503,
    );
  });

  // User routes: specs/product/users.md.
  app.post("/users", async (c) => {
    const body = await parseBody(c.req.raw, RegisterRequestSchema);
    if (!body.ok) {
      return c.json(body.error, 400);
    }
    const result = await accounts.register(body.value);
    if (!result.ok) {
      return c.json(
        {
          code: "email_taken",
          message: "An account with this email exists.",
        } satisfies ApiError,
        409,
      );
    }
    await verification.sendLink(result.value);
    return c.json(result.value satisfies User, 201);
  });

  app.post("/sessions", async (c) => {
    const body = await parseBody(c.req.raw, LogInRequestSchema);
    if (!body.ok) {
      return c.json(body.error, 400);
    }
    const result = await accounts.logIn(body.value);
    if (!result.ok) {
      return result.code === "email_not_verified"
        ? c.json(
            {
              code: "email_not_verified",
              message: "Verify your email before logging in.",
            } satisfies ApiError,
            403,
          )
        : c.json(invalidCredentials, 401);
    }
    return c.json(result.value satisfies Session);
  });

  app.get("/users/me", async (c) => {
    const token = bearerToken(c.req.header("authorization"));
    const user =
      token === undefined ? undefined : await accounts.authenticate(token);
    if (user === undefined) {
      return c.json(unauthenticated, 401);
    }
    return c.json(user satisfies User);
  });

  // About Me routes: specs/product/about-me.md.
  app.get("/users/me/about", async (c) => {
    const token = bearerToken(c.req.header("authorization"));
    const result =
      token === undefined ? undefined : await accounts.aboutMe(token);
    if (result?.ok !== true) {
      return c.json(unauthenticated, 401);
    }
    return c.json(result.value satisfies AboutMe);
  });

  app.put("/users/me/about", async (c) => {
    const token = bearerToken(c.req.header("authorization"));
    if (token === undefined) {
      return c.json(unauthenticated, 401);
    }
    const body = await parseBody(c.req.raw, UpdateAboutMeRequestSchema);
    if (!body.ok) {
      return c.json(body.error, 400);
    }
    const result = await accounts.updateAboutMe(token, body.value);
    if (!result.ok) {
      return c.json(unauthenticated, 401);
    }
    return c.json(result.value satisfies AboutMe);
  });

  app.put("/users/me/name", async (c) => {
    const token = bearerToken(c.req.header("authorization"));
    if (token === undefined) {
      return c.json(unauthenticated, 401);
    }
    const body = await parseBody(c.req.raw, UpdateNameRequestSchema);
    if (!body.ok) {
      return c.json(body.error, 400);
    }
    const result = await accounts.updateName(token, body.value);
    if (!result.ok) {
      return c.json(unauthenticated, 401);
    }
    return c.json(result.value satisfies User);
  });

  app.delete("/users/me/sessions", async (c) => {
    const token = bearerToken(c.req.header("authorization"));
    const result =
      token === undefined ? undefined : await accounts.logOut(token);
    if (result?.ok !== true) {
      return c.json(unauthenticated, 401);
    }
    return c.body(null, 204);
  });

  // Email verification routes: specs/product/email-verification.md.
  app.post("/email-verifications", async (c) => {
    const body = await parseBody(c.req.raw, VerifyEmailRequestSchema);
    if (!body.ok) {
      return c.json(body.error, 400);
    }
    const result = await verification.verify(body.value.token);
    if (!result.ok) {
      return c.json(
        {
          code: "invalid_token",
          message: "This link is not valid.",
        } satisfies ApiError,
        400,
      );
    }
    return c.body(null, 204);
  });

  app.post("/email-verifications/resend", async (c) => {
    const body = await parseBody(c.req.raw, ResendVerificationRequestSchema);
    if (!body.ok) {
      return c.json(body.error, 400);
    }
    await verification.resend(body.value.email);
    return c.body(null, 202);
  });

  app.put("/users/me/password", async (c) => {
    const token = bearerToken(c.req.header("authorization"));
    if (token === undefined) {
      return c.json(unauthenticated, 401);
    }
    const body = await parseBody(c.req.raw, ChangePasswordRequestSchema);
    if (!body.ok) {
      return c.json(body.error, 400);
    }
    const result = await accounts.changePassword(token, body.value);
    if (!result.ok) {
      return c.json(
        result.code === "unauthenticated"
          ? unauthenticated
          : invalidCredentials,
        401,
      );
    }
    return c.json(result.value satisfies Session);
  });

  // Password reset routes: specs/product/password-reset.md.
  if (passwordReset !== undefined) {
    app.post("/password-resets", async (c) => {
      const body = await parseBody(
        c.req.raw,
        RequestPasswordResetRequestSchema,
      );
      if (!body.ok) {
        return c.json(body.error, 400);
      }
      // RESET-2: the answer never waits for, or depends on, the lookup and
      // the email, so neither its status nor its timing says whether the
      // account exists. Failures are logged, not shown to the caller.
      passwordReset.request(body.value.email).catch((error: unknown) => {
        // Only the error's kind: an SMTP refusal can name the recipient,
        // and an email address must not reach the logs.
        console.error(
          `A password reset email failed: ${error instanceof Error ? error.name : "unknown error"}`,
        );
      });
      return c.body(null, 202);
    });

    app.post("/password-resets/confirm", async (c) => {
      const body = await parseBody(c.req.raw, ResetPasswordRequestSchema);
      if (!body.ok) {
        return c.json(body.error, 400);
      }
      const result = await passwordReset.confirm(
        body.value.token,
        body.value.password,
      );
      if (!result.ok) {
        return c.json(
          {
            code: "invalid_token",
            message: "This link is not valid.",
          } satisfies ApiError,
          400,
        );
      }
      return c.body(null, 204);
    });
  }

  app.notFound((c) =>
    c.json(
      {
        code: "not_found",
        message: `No route for ${c.req.method} ${c.req.path}.`,
      } satisfies ApiError,
      404,
    ),
  );

  app.onError((error, c) => {
    console.error(error);
    // Never leak internals (stack, error.message) to the caller.
    return c.json(
      {
        code: "internal_error",
        message: "Something went wrong.",
      } satisfies ApiError,
      500,
    );
  });

  return app;
}

/** One body for every failed log in, so it does not say which part was wrong. */
const invalidCredentials: ApiError = {
  code: "invalid_credentials",
  message: "The email or password is wrong.",
};

const unauthenticated: ApiError = {
  code: "unauthenticated",
  message: "A valid bearer token is needed.",
};

/** The token of an `Authorization: Bearer <token>` header, if there is one. */
function bearerToken(header: string | undefined): string | undefined {
  return /^Bearer (\S+)$/.exec(header ?? "")?.[1];
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: ApiError };

/** Reads a JSON body and parses it with its contract. */
async function parseBody<T>(
  request: Request,
  schema: z.ZodType<T>,
): Promise<Parsed<T>> {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return {
      ok: false,
      error: { code: "validation_failed", message: "The body is not JSON." },
    };
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    return {
      ok: false,
      error: {
        code: "validation_failed",
        message: "The body does not match its contract.",
        details: z.flattenError(result.error).fieldErrors,
      },
    };
  }
  return { ok: true, value: result.data };
}
