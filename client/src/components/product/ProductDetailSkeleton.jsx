const ProductDetailSkeleton = () => (
  <div className="mx-auto w-full max-w-screen-2xl px-3 py-8 sm:px-4 sm:py-10">
    {/* Breadcrumb placeholder */}
    <div className="h-5 w-32 nr-skeleton" />
    {/* Product detail placeholders */}
    <div className="mt-6 grid gap-8 lg:grid-cols-2 lg:gap-12">
      <div className="nr-skeleton aspect-square w-full rounded-card" />
      <div className="account-card space-y-5">
        <div className="h-5 w-28 nr-skeleton" />
        <div className="h-12 w-4/5 nr-skeleton" />
        <div className="h-8 w-40 nr-skeleton" />
        <div className="h-24 nr-skeleton" />
      </div>
    </div>
  </div>
);

export default ProductDetailSkeleton;
