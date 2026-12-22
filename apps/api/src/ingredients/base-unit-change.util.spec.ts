import {
  convertIngredientToNewBase,
  suggestBaseUnitFactor,
} from './base-unit-change.util';

const unit = (
  id: string,
  type: 'WEIGHT' | 'VOLUME' | 'COUNT',
  conversionFactor = 1,
) => ({ _id: id, code: id.toUpperCase(), type, conversionFactor });

describe('suggestBaseUnitFactor', () => {
  it('inverts an existing pack conversion (base ลัง, 1 ขวด = 1/12 ลัง -> 12)', () => {
    expect(
      suggestBaseUnitFactor(unit('case', 'COUNT'), unit('bottle', 'COUNT'), [
        { unitId: 'bottle', factor: 1 / 12 },
      ]),
    ).toBe(12);
  });

  it('uses the WEIGHT scale for kg -> g', () => {
    expect(
      suggestBaseUnitFactor(
        unit('kg', 'WEIGHT', 1),
        unit('g', 'WEIGHT', 0.001),
        [],
      ),
    ).toBe(1000);
  });

  it('returns null when the two units are unrelated', () => {
    expect(
      suggestBaseUnitFactor(unit('case', 'COUNT'), unit('bottle', 'COUNT'), []),
    ).toBeNull();
  });
});

describe('convertIngredientToNewBase', () => {
  it('turns the old base into a pack, rescales other packs, cost and min/max', () => {
    const result = convertIngredientToNewBase(
      {
        baseUnitId: 'case',
        unitConversions: [
          { unitId: 'pallet', factor: 50 }, // 1 pallet = 50 cases
          { unitId: 'bottle', factor: 1 / 12 }, // becomes the base -> dropped
        ],
        defaultCost: 600,
        minimumStock: 2,
        maximumStock: 10,
        zoneMinimums: [{ zoneId: 'kitchen', quantity: 1.5 }],
      },
      'bottle',
      12,
    );

    expect(result).toEqual({
      unitConversions: [
        { unitId: 'case', factor: 12 },
        { unitId: 'pallet', factor: 600 },
      ],
      zoneMinimums: [{ zoneId: 'kitchen', quantity: 18 }],
      defaultCost: 50,
      minimumStock: 24,
      maximumStock: 120,
    });
  });

  it('works for a factor below 1 (ขวด -> ลัง)', () => {
    const result = convertIngredientToNewBase(
      {
        baseUnitId: 'bottle',
        unitConversions: [{ unitId: 'case', factor: 12 }],
        defaultCost: 50,
        minimumStock: 24,
        maximumStock: 0,
      },
      'case',
      1 / 12,
    );

    expect(result).toEqual({
      unitConversions: [{ unitId: 'bottle', factor: 0.083333333 }],
      zoneMinimums: [],
      defaultCost: 600,
      minimumStock: 2,
      maximumStock: 0,
    });
  });
});
