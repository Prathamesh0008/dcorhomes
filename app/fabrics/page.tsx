import Link from "next/link";
import { ArrowRight } from "lucide-react";
import FabricCatalogueCard from "@/components/curtains/FabricCatalogueCard";
import FabricCategoryNavigation from "@/components/curtains/FabricCategoryNavigation";
import Container from "@/components/ui/Container";
import { activeVariants, categoryId, variantPhotos } from "@/lib/curtains/categories";
import { categories, fabricRecords } from "@/lib/server/fabric-records";
import { liveFabricCategory, publishedFabrics } from "@/lib/server/published-fabrics";
import { pageMetadata } from "@/lib/seo";

export const metadata = pageMetadata(
  "Curtain Fabrics",
  "Browse curtain fabrics by material, compare shades and explore fabric details.",
  "/fabrics",
);

export default async function FabricsPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string | string[] }>;
}) {
  const [repository, catalogueCategories, published, { category }] = await Promise.all([
    fabricRecords(),
    categories(),
    publishedFabrics(),
    searchParams,
  ]);
  const records = new Map(repository.map((fabric) => [fabric.id, fabric]));
  const materials = new Map(catalogueCategories.map((item) => [item.id, item]));
  for (const fabric of published) {
    if (fabric.active === false) {
      records.delete(fabric.id);
      continue;
    }
    records.set(fabric.id, fabric);
    const item = liveFabricCategory(fabric);
    if (!materials.has(item.id)) materials.set(item.id, item);
  }
  const available = [...records.values()].filter((fabric) => activeVariants(fabric).length);
  const groups = [...materials.values()]
    .filter((item) => item.active !== false)
    .map(({ id, name }) => ({
      id,
      name,
      fabrics: available.filter((fabric) => categoryId(fabric) === id),
    }))
    .filter((group) => group.fabrics.length > 0);
  const selected = groups.find((group) => group.id === category);
  const items = groups.map(({ id, name, fabrics }) => {
    const first = fabrics[0];
    const shade = activeVariants(first)[0];
    return {
      id,
      name,
      image: variantPhotos(first, shade?.id ?? "")[0]?.src ?? first.images[0],
      count: fabrics.length,
      href: `/fabrics?category=${encodeURIComponent(id)}`,
      selected: selected?.id === id,
    };
  });

  return (
    <Container className="py-10 md:py-16">
      <div className="flex flex-wrap items-center justify-between gap-5">
        <h1 className="m-0 text-4xl font-medium tracking-tight md:text-6xl">
          Curtain Fabrics
        </h1>
        <Link
          href="/collections"
          className="inline-flex min-h-12 items-center gap-4 rounded-full bg-ink px-6 text-sm text-paper"
        >
          Fabric Swatch Search <ArrowRight aria-hidden size={17} />
        </Link>
      </div>
      <FabricCategoryNavigation items={items} />
      <div className="my-8 flex items-center justify-between gap-4">
        <h2 className="m-0 text-2xl font-medium tracking-tight">
          {selected?.name ?? "All fabrics"}
        </h2>
        {selected && (
          <Link href="/fabrics" className="py-3 text-sm underline underline-offset-4">
            View all fabrics
          </Link>
        )}
      </div>
      <div className="grid gap-x-6 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {(selected ? [selected] : groups).flatMap((group) =>
          group.fabrics.map((fabric) => (
            <FabricCatalogueCard key={fabric.id} fabric={fabric} category={group.name} />
          )),
        )}
      </div>
    </Container>
  );
}
