import type { RequestHandler } from "express";
import type { ZodType } from "zod";

type RequestPart = "body" | "params" | "query";

export function validate(part: RequestPart, schema: ZodType): RequestHandler {
  return (request, _response, next) => {
    const result = schema.safeParse(request[part]);

    if (!result.success) {
      next(result.error);
      return;
    }

    request[part] = result.data;
    next();
  };
}
