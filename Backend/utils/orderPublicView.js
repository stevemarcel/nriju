// Strip internal acquisition costs, allocation data and external proof notes from non-admin responses.
export const orderPublicView = (order) => {
  const source = order?.toJSON ? order.toJSON() : order;
  const {
    handoffOtpVersion,
    deliveryEvidence,
    externalDeliveredBy,
    checkoutKey,
    checkoutFingerprint,
    ...publicOrder
  } = source;
  return {
    ...publicOrder,
    items: (source.items || []).map(({ stockAllocations, costOfGoodsSold, ...item }) => item),
  };
};
