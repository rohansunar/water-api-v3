import {
  EMPTY_JAR_DEFAULT_PRICE,
  EMPTY_JAR_PRODUCT_NAME,
  ensureEmptyJarProduct,
  isReservedJarName,
} from 'src/product/jar-product.util';

describe('isReservedJarName', () => {
  it('matches the canonical name case-insensitively with surrounding whitespace', () => {
    for (const name of [
      'Empty Jar',
      'empty jar',
      '  EMPTY JAR  ',
      'EmPtY jAr',
    ]) {
      expect(isReservedJarName(name)).toBe(true);
    }
  });

  it('does not match nearby but distinct names', () => {
    for (const name of [
      'Empty Jars',
      'Empty',
      'Jar',
      'Empty-Jar',
      'Emptyjar',
    ]) {
      expect(isReservedJarName(name)).toBe(false);
    }
  });
});

describe('ensureEmptyJarProduct', () => {
  const makeDb = () => ({
    product: {
      findFirst: jest.fn(),
      create: jest.fn(),
    },
  });

  it('creates the jar product when missing', async () => {
    const db = makeDb();
    db.product.findFirst.mockResolvedValue(null);
    db.product.create.mockResolvedValue({ id: 'jar-1' });

    await ensureEmptyJarProduct(db as any, 'seller-1');

    expect(db.product.findFirst).toHaveBeenCalledWith({
      where: { sellerId: 'seller-1', isJarProduct: true },
      select: { id: true },
    });
    expect(db.product.create).toHaveBeenCalledWith({
      data: {
        sellerId: 'seller-1',
        name: EMPTY_JAR_PRODUCT_NAME,
        price: EMPTY_JAR_DEFAULT_PRICE,
        isJarProduct: true,
      },
    });
  });

  it('is idempotent: does nothing when the jar product already exists', async () => {
    const db = makeDb();
    db.product.findFirst.mockResolvedValue({ id: 'jar-1' });

    await ensureEmptyJarProduct(db as any, 'seller-1');

    expect(db.product.create).not.toHaveBeenCalled();
  });
});
