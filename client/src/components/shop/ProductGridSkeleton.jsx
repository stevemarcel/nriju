const ProductGridSkeleton = () => (
  <div
    className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 2xl:grid-cols-4"
    aria-label="Loading products"
  >
    {Array.from({ length: 8 }, (_, index) => (
      <div key={index} className="public-product-card">
        {/* Product image placeholder */}
        <div className="nr-skeleton aspect-square w-full rounded-xl" />
        <div className="nr-skeleton mt-3 h-4 w-3/4" />
        <div className="nr-skeleton mt-3 h-9 w-full" />
      </div>
    ))}
  </div>
);

export default ProductGridSkeleton;
