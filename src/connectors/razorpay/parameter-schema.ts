/**
 * The parameter schema for the Razorpay refund capability (decision ACC-D2, AC-05).
 *
 * The capability is `payments:refund` (see PAYMENTS_REFUND_CAPABILITY). Its payment is the request
 * target, checked by the connector against `pay_...`. Its only parameter is `amount`, in paise: a
 * positive whole number. The connector already refuses anything else; this schema lets the platform
 * refuse it earlier, with the field named, before policy evaluation.
 *
 * `max` is a sanity bound (Rs 10,00,000 in paise), not the refund policy's limit. The policy's
 * ceiling is a business rule and is enforced by the policy, which refuses an amount above it.
 *
 * Plain data, so this package does not depend on @parmana/capability-registry. Its shape matches
 * ParameterSchema there.
 */
import { PAYMENTS_REFUND_CAPABILITY } from "./razorpay-connector.js";

export const PAYMENTS_REFUND_PARAMETER_SCHEMA = {
  amount: { type: "integer", required: true, min: 1, max: 100000000 },
} as const;

/** The schema registry entry for this connector, keyed by capability. */
export const RAZORPAY_PARAMETER_SCHEMAS = {
  [PAYMENTS_REFUND_CAPABILITY]: PAYMENTS_REFUND_PARAMETER_SCHEMA,
} as const;
