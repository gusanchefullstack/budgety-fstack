import { timingSafeEqual } from "node:crypto";
import { type AuthFn, localDev } from "eve/channels/auth";
import { eveChannel } from "eve/channels/eve";

// Only the app's own server code calls this agent (architecture § 9): it sends a shared service token.
// Browsers never reach it, and the user's ID travels in the request text chosen by code, not by the model.
const serviceToken: AuthFn<Request> = async (request) => {
  const expected = process.env.EVE_SERVICE_TOKEN;
  const header = request.headers.get("authorization") ?? "";
  if (!expected || !header.startsWith("Bearer ")) return null;
  const given = Buffer.from(header.slice("Bearer ".length));
  const wanted = Buffer.from(expected);
  if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return null;
  return {
    authenticator: "service-token",
    principalId: "budgety-app",
    principalType: "service",
    attributes: {},
  };
};

export default eveChannel({ auth: [serviceToken, localDev()] });
