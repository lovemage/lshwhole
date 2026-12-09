interface PriceInput {
  isWholesale: boolean;
  wholesalePrice?: number | null;
  retailPrice?: number | null;
  variantPrice?: number | null;
}

/** 批發會員一律用商品批發價；零售會員用規格價。沒有對應價格時用商品零售價。 */
export const resolveUnitPrice = ({ isWholesale, wholesalePrice, retailPrice, variantPrice }: PriceInput): number => {
  const tierPrice = Number((isWholesale ? wholesalePrice : variantPrice) ?? 0);
  return Math.floor(tierPrice > 0 ? tierPrice : Number(retailPrice ?? 0));
};
