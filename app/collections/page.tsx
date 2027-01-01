import CatalogueBrowser from "@/components/curtains/CatalogueBrowser";
import { categories } from "@/lib/server/fabric-records";
import { searchSwatches } from "@/lib/server/swatch-search";
import { parseSwatchQuery } from "@/lib/curtains/swatch-query";
import { pageMetadata } from "@/lib/seo";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const params = await searchParams;
  const keys = Object.keys(params).filter(
    (key) => !key.startsWith("utm_") && key !== "gclid",
  );

  const query = parseSwatchQuery(params);
  const paginationOnly =
    keys.every((key) =>
      ["page", "sort", "direction", "view", "size"].includes(key),
    ) &&
    query.sort === "name" &&
    query.direction === "asc" &&
    query.pageSize === 24;

  const page = paginationOnly
    ? (await searchSwatches(query)).page
    : 1;
  const hasPage = paginationOnly && page > 1;

  return pageMetadata(
    hasPage
      ? `Curtain fabric references — page ${page}`
      : "Fabric Swatch Search",
    "Browse illustrative curtain fabric shades and enquire for confirmed specifications.",
    "/collections" + (hasPage ? `?page=${page}` : ""),
    {
      index: keys.length === 0,
      override: hasPage ? {} : undefined,
    },
  );
}

export default async function Collections({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const { category, color, layer, sort, direction, page, size } =
    await searchParams;

  const query = parseSwatchQuery({
    category,
    color,
    layer,
    sort,
    direction,
    page,
    size,
  });

  const result = await searchSwatches(query);
  const availableCategories = await categories();

  return (
    <CatalogueBrowser
      result={result}
      query={query}
      categories={availableCategories}
    />
  );
}