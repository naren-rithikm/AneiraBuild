import { describe, expect, test } from 'vitest';
import { computeJewelleryPrice } from '@/lib/jewellery-price';

// Mirrors the real `metal_rates` metaobject keys.
const RATES = {
  gold_24: 8000,
  gold_22: 7000,
  gold_18: 6000,
  silver: 90,
  lab_diamond_rate: 12000, // ₹/carat
};

describe('computeJewelleryPrice', () => {
  test('gold_22 + percent making + flat stone cost + GST', () => {
    const b = computeJewelleryPrice(
      {
        metalType: 'gold_22',
        metalWeight: 8,
        makingType: 'percent',
        makingValue: 12,
        stoneCost: 24000, // flat total stone charge, added as-is
      },
      RATES
    )!;
    expect(b.metalLabel).toBe('Gold 22K');
    expect(b.metalRate).toBe(7000);
    expect(b.metalValue).toBe(56000); // 8*7000
    expect(b.makingGross).toBe(6720); // 12%
    expect(b.making).toBe(6720); // no discount
    expect(b.stone).toBe(24000); // flat
    expect(b.subtotal).toBe(86720);
    expect(b.gst).toBe(Math.round(86720 * 0.03));
    expect(b.total).toBe(86720 + Math.round(86720 * 0.03));
  });

  test('gold discount % reduces the gold charge', () => {
    const b = computeJewelleryPrice(
      {
        metalType: 'gold_22',
        metalWeight: 10,
        goldDiscountPct: 20, // 20% off the gold
        makingValue: 0,
      },
      RATES
    )!;
    expect(b.metalValue).toBe(70000); // 10*7000 (gross, shown)
    expect(b.goldDiscount).toBe(14000); // 20% of 70000
    expect(b.subtotal).toBe(70000 - 14000); // net gold, no making/stone
  });

  test('gold + making discounts stack; 0% discounts change nothing', () => {
    const withZero = computeJewelleryPrice(
      { metalType: 'gold_22', metalWeight: 10, makingValue: 10, goldDiscountPct: 0, makingDiscountPct: 0 },
      RATES
    )!;
    const without = computeJewelleryPrice(
      { metalType: 'gold_22', metalWeight: 10, makingValue: 10 },
      RATES
    )!;
    expect(withZero.total).toBe(without.total); // 0% = no change

    const discounted = computeJewelleryPrice(
      { metalType: 'gold_22', metalWeight: 10, makingValue: 10, goldDiscountPct: 50, makingDiscountPct: 50 },
      RATES
    )!;
    expect(discounted.goldDiscount).toBe(35000); // 50% of 70000
    expect(discounted.makingDiscount).toBe(3500); // 50% of (10% of 70000 = 7000)
    expect(discounted.subtotal).toBe(35000 + 3500); // net gold + net making
  });

  test('making discount % reduces the making charge', () => {
    const b = computeJewelleryPrice(
      {
        metalType: 'gold_22',
        metalWeight: 10,
        makingType: 'percent',
        makingValue: 10,
        makingDiscountPct: 20, // 20% off the making
      },
      RATES
    )!;
    expect(b.metalValue).toBe(70000); // 10*7000
    expect(b.makingGross).toBe(7000); // 10% of 70000
    expect(b.makingDiscount).toBe(1400); // 20% of 7000
    expect(b.making).toBe(5600); // net
    expect(b.subtotal).toBe(70000 + 5600);
  });

  test('per-gram making, gold_18', () => {
    const b = computeJewelleryPrice(
      { metalType: 'gold_18', metalWeight: 10, makingType: 'per_gram', makingValue: 600 },
      RATES
    )!;
    expect(b.metalLabel).toBe('Gold 18K');
    expect(b.metalRate).toBe(6000);
    expect(b.makingGross).toBe(6000); // 600*10
    expect(b.subtotal).toBe(66000);
  });

  test('silver uses the silver rate', () => {
    const b = computeJewelleryPrice({ metalType: 'silver', metalWeight: 25 }, RATES)!;
    expect(b.metalLabel).toBe('Silver');
    expect(b.metalRate).toBe(90);
    expect(b.metalValue).toBe(2250);
  });

  test('gold/silver price per gram (g)', () => {
    expect(computeJewelleryPrice({ metalType: 'gold_22', metalWeight: 5 }, RATES)!.unit).toBe('g');
    expect(computeJewelleryPrice({ metalType: 'silver', metalWeight: 5 }, RATES)!.unit).toBe('g');
  });

  test('diamond material is priced per carat (ct) and labelled "Diamond"', () => {
    const b = computeJewelleryPrice(
      { metalType: 'lab_diamond_rate', metalWeight: 2 }, // 2 carats
      RATES
    )!;
    expect(b.metalLabel).toBe('Diamond');
    expect(b.unit).toBe('ct');
    expect(b.metalRate).toBe(12000);
    expect(b.metalValue).toBe(24000); // 2 ct × 12000
  });

  test('metal_type "diamond" resolves to lab_diamond_rate and prices per carat', () => {
    // A diamond PRODUCT: metal_type=diamond, weight is the carat count.
    const b = computeJewelleryPrice({ metalType: 'diamond', metalWeight: 2 }, RATES)!;
    expect(b.metalLabel).toBe('Diamond');
    expect(b.unit).toBe('ct');
    expect(b.metalRate).toBe(12000); // RATES.lab_diamond_rate
    expect(b.metalValue).toBe(24000); // 2 ct × 12000
    // The clean "lab_diamond_rate" value also works as metal_type.
    expect(
      computeJewelleryPrice({ metalType: 'lab_diamond_rate', metalWeight: 2 }, RATES)!.unit
    ).toBe('ct');
  });

  test('makingLabel is always "Making charge"; stone label follows stoneType', () => {
    const plain = computeJewelleryPrice(
      { metalType: 'gold_22', metalWeight: 5, makingValue: 10, stoneCost: 1000 },
      RATES
    )!;
    expect(plain.makingLabel).toBe('Making charge');
    expect(plain.stoneLabel).toBe('Stone charge');

    const diamondStone = computeJewelleryPrice(
      {
        metalType: 'gold_22',
        metalWeight: 5,
        stoneCost: 10000,
        stoneType: 'diamond',
        stoneWeight: 2,
      },
      RATES
    )!;
    expect(diamondStone.stoneLabel).toBe('Diamond charge');
    expect(diamondStone.stoneWeight).toBe(2); // carats shown next to the line
    expect(plain.stoneWeight).toBe(0); // none for a plain stone charge
  });

  test('flat stone cost is added as-is', () => {
    const b = computeJewelleryPrice(
      { metalType: 'gold_22', metalWeight: 4, stoneCost: 50000 },
      RATES
    )!;
    expect(b.stone).toBe(50000);
    expect(b.subtotal).toBe(4 * 7000 + 50000); // metal + flat stone, no making
  });

  test('no stone field → stone is 0, only available params count', () => {
    const b = computeJewelleryPrice(
      { metalType: 'gold_22', metalWeight: 4 },
      RATES
    )!;
    expect(b.stone).toBe(0);
    expect(b.subtotal).toBe(4 * 7000);
  });

  test('blank metalType falls back to gold_22; a named material is NOT silently priced as gold', () => {
    // Blank → gold-first default.
    expect(computeJewelleryPrice({ metalWeight: 5 }, RATES)!.metalLabel).toBe('Gold 22K');
    // Named material with a matching rate → that material (here silver exists).
    expect(computeJewelleryPrice({ metalType: 'silver', metalWeight: 5 }, RATES)!.metalLabel).toBe(
      'Silver'
    );
    // Named material with NO matching metaobject rate → null, never gold_22.
    expect(computeJewelleryPrice({ metalType: 'platinum', metalWeight: 5 }, RATES)).toBeNull();
  });

  test('rate lookup tolerates label-style metaobject keys (gold_22k_rate, silver_925_rate)', () => {
    const labelRates = {
      gold_22k_rate: 13390,
      gold_18k_rate: 11100,
      silver_925_rate: 255,
      platinum_rate: 1000,
      lab_diamond_rate: 10000,
    };
    // Products use clean metal_type values; the metaobject uses label-style keys.
    expect(
      computeJewelleryPrice({ metalType: 'gold_22', metalWeight: 2 }, labelRates)!.metalRate
    ).toBe(13390);
    expect(
      computeJewelleryPrice({ metalType: 'silver', metalWeight: 2 }, labelRates)!.metalRate
    ).toBe(255);
    // Exact key still wins when present.
    expect(
      computeJewelleryPrice({ metalType: 'gold_22', metalWeight: 2 }, { gold_22: 7000, ...labelRates })!
        .metalRate
    ).toBe(7000);
  });

  test('explicit metalRate override wins', () => {
    const b = computeJewelleryPrice(
      { metalType: 'gold_22', metalWeight: 4, metalRate: 7500 },
      RATES
    )!;
    expect(b.metalRate).toBe(7500);
  });

  test('returns null without weight, without rates, or undefined', () => {
    expect(computeJewelleryPrice({ metalType: 'gold_22' }, RATES)).toBeNull();
    expect(computeJewelleryPrice({ metalType: 'gold_22', metalWeight: 8 }, null)).toBeNull();
    expect(computeJewelleryPrice({ metalWeight: 8 }, { gold_18: 6000 })).toBeNull(); // no gold_22
    expect(computeJewelleryPrice(undefined, RATES)).toBeNull();
  });
});
