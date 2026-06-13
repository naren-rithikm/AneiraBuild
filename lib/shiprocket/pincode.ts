import 'server-only';
import { z } from 'zod';
import { logger } from '@/lib/logger';
import { getRedis } from '@/lib/upstash';
import { isShiprocketConfigured, shiprocketGet } from './client';

export type PincodeServiceability = {
  serviceable: boolean;
  pincode: string;
  etaDays: number | null; // null = unknown
  codAvailable: boolean;
  freeShippingEligible: boolean; // > ₹50k auto-free
  source: 'shiprocket' | 'stub' | 'cache';
};

export const pincodeSchema = z
  .string()
  .trim()
  .regex(/^[1-9]\d{5}$/, 'Pincode must be 6 digits and not start with 0');

const CACHE_TTL_SECONDS = 60 * 60; // 1 hour

/** Stub response — used when creds missing. Conservative: assume yes. */
function stubResponse(pincode: string): PincodeServiceability {
  return {
    serviceable: true,
    pincode,
    etaDays: 3,
    codAvailable: pincode.startsWith('6'), // South India COD-friendly
    freeShippingEligible: false,
    source: 'stub',
  };
}

/** Check pincode serviceability + ETA + COD. Cached for 1 hour per pincode. */
export async function checkServiceability(
  pincode: string,
  opts: { weightKg?: number; orderValueInr?: number } = {},
): Promise<PincodeServiceability> {
  const parsed = pincodeSchema.safeParse(pincode);
  if (!parsed.success) {
    return {
      serviceable: false,
      pincode,
      etaDays: null,
      codAvailable: false,
      freeShippingEligible: false,
      source: 'stub',
    };
  }
  const safePin = parsed.data;
  const orderValue = opts.orderValueInr ?? 0;
  const freeShippingEligible = orderValue >= 50_000;

  // Try cache
  const cacheKey = `pincode:${safePin}`;
  const redis = getRedis();
  if (redis) {
    try {
      const cached = await redis.get<PincodeServiceability>(cacheKey);
      if (cached) {
        return { ...cached, freeShippingEligible, source: 'cache' };
      }
    } catch (err) {
      logger.warn(
        { err: err instanceof Error ? err.message : String(err), pincode: safePin },
        'pincode: Redis read failed',
      );
    }
  }

  // No real creds → stub
  if (!isShiprocketConfigured()) {
    const result = { ...stubResponse(safePin), freeShippingEligible };
    return result;
  }

  // Real Shiprocket call
  try {
    type SR = {
      data?: {
        available_courier_companies?: Array<{
          courier_company_id: number;
          courier_name: string;
          etd?: string;
          estimated_delivery_days?: string;
          cod?: number;
          rate?: number;
          freight_charge?: number;
        }>;
      };
    };

    const sr = await shiprocketGet<SR>('/courier/serviceability/', {
      pickup_postcode: '600088', // Chennai atelier
      delivery_postcode: safePin,
      weight: opts.weightKg ?? 0.5, // 500g default for jewellery
      cod: 1,
    });

    const couriers = sr.data?.available_courier_companies ?? [];
    if (couriers.length === 0) {
      const result: PincodeServiceability = {
        serviceable: false,
        pincode: safePin,
        etaDays: null,
        codAvailable: false,
        freeShippingEligible,
        source: 'shiprocket',
      };
      if (redis) {
        try {
          await redis.set(cacheKey, result, { ex: CACHE_TTL_SECONDS });
        } catch {
          /* cache write best-effort */
        }
      }
      return result;
    }

    // Best-case ETA across couriers
    const etas = couriers
      .map((c) => {
        const days = c.estimated_delivery_days ?? c.etd;
        if (!days) return null;
        const n = parseInt(String(days), 10);
        return Number.isFinite(n) ? n : null;
      })
      .filter((n): n is number => n !== null);
    const etaDays = etas.length > 0 ? Math.min(...etas) : 5;

    const codAvailable = couriers.some((c) => c.cod === 1);

    const result: PincodeServiceability = {
      serviceable: true,
      pincode: safePin,
      etaDays,
      codAvailable,
      freeShippingEligible,
      source: 'shiprocket',
    };
    if (redis) {
      try {
        await redis.set(cacheKey, result, { ex: CACHE_TTL_SECONDS });
      } catch {
        /* cache write best-effort */
      }
    }
    return result;
  } catch (err) {
    logger.warn(
      { err: err instanceof Error ? err.message : String(err), pincode: safePin },
      'pincode: Shiprocket call failed, returning stub',
    );
    return { ...stubResponse(safePin), freeShippingEligible };
  }
}
