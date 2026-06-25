/**
 * Shiprocket integration types.
 *
 * Mirrors the Shiprocket Adhoc Orders API surface we use. Pure
 * declarations — no IO, no `'server-only'`, importable from tests +
 * client (helpers) without dragging anything heavy.
 */

/** Status enum on shipments.status — must mirror the CHECK constraint. */
export type ShipmentStatus =
  | 'pending'
  | 'order-created'
  | 'awb-assigned'
  | 'pickup-scheduled'
  | 'in-transit'
  | 'out-for-delivery'
  | 'delivered'
  | 'rto-initiated'
  | 'rto-delivered'
  | 'cancelled'
  | 'failed';

/**
 * Shiprocket payload required by POST /orders/create/adhoc.
 *
 * Subset of fields we send. All money in INR (no paise — Shiprocket
 * uses rupees as decimal). Address fields land in the Shiprocket
 * order screen so operator can sanity-check before pickup.
 */
export type ShiprocketAdhocOrderInput = {
  order_id: string;
  order_date: string; // YYYY-MM-DD HH:mm
  pickup_location: string; // must match a Shiprocket pickup name

  billing_customer_name: string;
  billing_last_name: string;
  billing_address: string;
  billing_address_2?: string;
  billing_city: string;
  billing_pincode: string;
  billing_state: string;
  billing_country: string;
  billing_email: string;
  billing_phone: string;

  /** When true, copy billing → shipping; we always set this to 1
   *  because Shopify's billing + shipping are usually identical. */
  shipping_is_billing: 0 | 1;

  /** Each line item, name + sku + price + qty. */
  order_items: ShiprocketOrderItem[];

  /** "Prepaid" | "COD". Our checkout is Shopify Payments only → Prepaid. */
  payment_method: 'Prepaid' | 'COD';

  sub_total: number; // rupees
  length: number; // cm
  breadth: number; // cm
  height: number; // cm
  weight: number; // kg

  /** Optional channel id (Shiprocket "Channels"). Empty string → Custom. */
  channel_id?: string;
  comment?: string;
};

export type ShiprocketOrderItem = {
  name: string;
  sku: string;
  units: number;
  selling_price: number; // rupees
};

/** Response from /orders/create/adhoc (subset we read). */
export type ShiprocketAdhocOrderResponse = {
  order_id: number; // Shiprocket order id (numeric)
  shipment_id: number;
  status: string;
  status_code: number;
  onboarding_completed_now: number;
  awb_code: string | null;
  courier_company_id: number | null;
  courier_name: string | null;
};

/** Response from /courier/assign/awb. */
export type ShiprocketAwbResponse = {
  awb_assign_status: number;
  response?: {
    data?: {
      awb_code?: string;
      courier_company_id?: number;
      courier_name?: string;
    };
  };
};

/** Response from /courier/serviceability — subset we read. */
export type ShiprocketServiceabilityResponse = {
  data: {
    available_courier_companies: Array<{
      courier_company_id: number;
      courier_name: string;
      rate: number;
      estimated_delivery_days: string;
      is_surface: boolean;
      cod: number;
    }>;
  };
};
