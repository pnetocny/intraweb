import { apiError, type ApiErrorCode } from "@/lib/api-error";
import type { MerchOrderFailure } from "@/features/merch/merch-orders";

export function merchFailureResponse(failure: MerchOrderFailure): Response {
  const code = failure.code as ApiErrorCode;
  return apiError(code, {
    message: failure.message,
    details: failure.details,
  });
}
