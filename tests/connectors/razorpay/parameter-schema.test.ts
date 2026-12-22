import { describe, expect, it } from "vitest";

import { PAYMENTS_REFUND_CAPABILITY } from "../../../src/connectors/razorpay/razorpay-connector.js";
import {
  PAYMENTS_REFUND_PARAMETER_SCHEMA,
  RAZORPAY_PARAMETER_SCHEMAS,
} from "../../../src/connectors/razorpay/parameter-schema.js";

describe("Razorpay parameter schema (ACC-D2)", () => {
  it("is keyed by the capability the connector registers", () => {
    expect(Object.keys(RAZORPAY_PARAMETER_SCHEMAS)).toEqual([
      PAYMENTS_REFUND_CAPABILITY,
    ]);
    expect(PAYMENTS_REFUND_CAPABILITY).toBe("payments:refund");
  });

  it("requires amount as a positive whole number of paise, and declares no other field", () => {
    expect(Object.keys(PAYMENTS_REFUND_PARAMETER_SCHEMA)).toEqual(["amount"]);
    expect(PAYMENTS_REFUND_PARAMETER_SCHEMA.amount).toEqual({
      type: "integer",
      required: true,
      min: 1,
      max: 100000000,
    });
  });
});
