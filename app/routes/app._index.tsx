import { useMemo } from "react";
import type {
  ActionFunctionArgs,
  HeadersFunction,
  LoaderFunctionArgs,
} from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";
import { boundary } from "@shopify/shopify-app-react-router/server";
import type {
  ShopifyProduct,
  ShopifyProductsQueryResponse,
  ShopifyProductStatus,
} from "../types/shopify";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin } = await authenticate.admin(request);

  const query = `
    {
      products(first: 250) {
        edges {
          node {
            id
            title
            status
            totalInventory
            handle
            images(first: 1) {
              edges {
                node {
                  url
                  altText
                }
              }
            }
          }
        }
      }
    }
  `;

  const response = await admin.graphql(query);
  const data = (await response.json()) as ShopifyProductsQueryResponse;

  // Extract clean array of products
  return data.data.products.edges.map((edge) => edge.node);
};


export const action = async ({ request }: ActionFunctionArgs) => {
  const formData = await request.formData();
  const intent = formData.get("intent");

  if (intent !== "delete") {
    return Response.json({ ok: false, error: "Unsupported intent" }, { status: 400 });
  }

  const productId = formData.get("productId");

  if (typeof productId !== "string" || productId.length === 0) {
    return Response.json({ ok: false, error: "Missing product id" }, { status: 400 });
  }

  const { admin } = await authenticate.admin(request);

  const mutation = `
    mutation ProductDelete($input: ProductDeleteInput!) {
      productDelete(input: $input) {
        deletedProductId
        userErrors {
          field
          message
        }
      }
    }
  `;

  const response = await admin.graphql(mutation, {
    variables: {
      input: {
        id: productId,
      },
    },
  });

  const result = (await response.json()) as {
    data?: {
      productDelete?: {
        deletedProductId?: string;
        userErrors?: Array<{
          field?: string[] | null;
          message: string;
        }>;
      };
    };
    errors?: Array<{ message: string }>;
  };

  if (result.errors?.length) {
    return Response.json(
      {
        ok: false,
        error: "Product deletion failed",
        details: result.errors,
      },
      { status: 500 }
    );
  }

  const { productDelete } = result.data ?? {};

  if (!productDelete) {
    return Response.json(
      { ok: false, error: "Unexpected response from Shopify" },
      { status: 500 }
    );
  }

  if (productDelete.userErrors?.length) {
    return Response.json(
      {
        ok: false,
        error: "Shopify reported an issue deleting the product",
        details: productDelete.userErrors,
      },
      { status: 400 }
    );
  }

  return Response.json(
    {
      ok: true,
      deletedProductId: productDelete.deletedProductId,
    },
    { status: 200 }
  );
};


export default function Index() {
  const products = useLoaderData<typeof loader>();
  const fetcher = useFetcher<{
    ok: boolean;
    deletedProductId?: string;
    error?: string;
  }>();

  const isSubmitting = fetcher.state === "submitting";
  const pendingProductId =
    (fetcher.formData?.get("productId") as string | null) ?? null;

  type SummaryTotals = {
    totalInventory: number;
    activeCount: number;
    draftCount: number;
    archivedCount: number;
  };

  const { totalInventory, activeCount, draftCount, archivedCount } = useMemo(() => {
    return products.reduce<SummaryTotals>(
      (acc, product: ShopifyProduct) => {
        acc.totalInventory += product.totalInventory ?? 0;

        switch (product.status) {
          case "ACTIVE":
            acc.activeCount += 1;
            break;
          case "DRAFT":
            acc.draftCount += 1;
            break;
          case "ARCHIVED":
            acc.archivedCount += 1;
            break;
          default:
            break;
        }

        return acc;
      },
      {
        totalInventory: 0,
        activeCount: 0,
        draftCount: 0,
        archivedCount: 0,
      }
    );
  }, [products]);

  const stats = useMemo(
    () => [
      {
        label: "Total products",
        value: products.length,
        subtitle: "Synced from your Shopify catalog",
      },
      {
        label: "Active",
        value: activeCount,
        subtitle: "Ready for customers",
      },
      {
        label: "Drafts",
        value: draftCount,
        subtitle: "Need finishing touches",
      },
      {
        label: "Archived",
        value: archivedCount,
        subtitle: "Stored for later",
      },
      {
        label: "Total inventory",
        value: totalInventory,
        subtitle: "Across all variants",
      },
    ],
    [activeCount, archivedCount, draftCount, products.length, totalInventory]
  );

  const getStatusBadgeClasses = (status: ShopifyProductStatus | undefined) => {
    switch (status) {
      case "ACTIVE":
        return "bg-emerald-100 text-emerald-700 border-emerald-200";
      case "DRAFT":
        return "bg-amber-100 text-amber-700 border-amber-200";
      case "ARCHIVED":
        return "bg-slate-200 text-slate-700 border-slate-300";
      default:
        return "bg-slate-100 text-slate-600 border-slate-200";
    }
  };

  const getFormattedNumber = useMemo(() => {
    return new Intl.NumberFormat("en-US").format;
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <div className="mx-auto max-w-6xl px-6 py-10 space-y-10">
        <section className="rounded-3xl bg-gradient-to-br from-indigo-500 via-indigo-600 to-sky-500 text-white shadow-xl">
          <div className="px-8 py-10">
            <p className="uppercase tracking-widest text-sm text-indigo-100">
              Catalog Overview
            </p>
            <h1 className="mt-3 text-3xl font-semibold sm:text-4xl">
              Products at a glance
            </h1>
            <p className="mt-5 max-w-2xl text-indigo-100/80">
              Stay on top of your catalog with a summarized view of product
              status, inventory, and imagery. Tap into the cards below to get a
              sense of what needs attention.
            </p>
          </div>
        </section>

        <section>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {stats.map((stat) => (
              <article
                key={stat.label}
                className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
              >
                <p className="text-sm font-medium text-slate-500">
                  {stat.label}
                </p>
                <p className="mt-3 text-3xl font-semibold text-slate-900">
                  {getFormattedNumber(stat.value)}
                </p>
                <p className="mt-2 text-sm text-slate-500">{stat.subtitle}</p>
              </article>
            ))}
          </div>
        </section>

        <section>
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 className="text-xl font-semibold text-slate-900">
                Product gallery
              </h2>
              <p className="text-sm text-slate-500">
                All products synced from your Shopify store, including draft
                and archived entries.
              </p>
            </div>
          </div>

          {products.length === 0 ? (
            <div className="mt-10 rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
              <h3 className="text-lg font-medium text-slate-800">
                No products yet
              </h3>
              <p className="mt-2 text-sm text-slate-500">
                Once products appear in your Shopify catalog, they will show up
                here automatically.
              </p>
            </div>
          ) : (
            <ul className="mt-8 grid gap-6 sm:grid-cols-2 xl:grid-cols-3">
              {products.map((product) => {
                const image = product.images.edges[0]?.node.url;
                const alt =
                  product.images.edges[0]?.node.altText || product.title;

                return (
                  <li
                    key={product.id}
                    className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-[3px] hover:shadow-md"
                  >
                    <div className="relative">
                      {image ? (
                        <img
                          src={image}
                          alt={alt}
                          className="h-48 w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-48 w-full items-center justify-center bg-slate-100 text-slate-400">
                          <span className="text-sm">No image available</span>
                        </div>
                      )}
                      <span
                        className={`absolute left-4 top-4 inline-flex items-center rounded-full border px-3 py-1 text-xs font-medium uppercase tracking-wide ${getStatusBadgeClasses(
                          product.status
                        )}`}
                      >
                        {product.status ?? "Unknown"}
                      </span>
                    </div>

                    <div className="flex flex-1 flex-col gap-4 p-6">
                    <div className="flex items-start justify-between gap-4">
                        <h3 className="text-lg font-semibold text-slate-900">
                          {product.title}
                        </h3>
                      <fetcher.Form method="post">
                        <input type="hidden" name="intent" value="delete" />
                        <input
                          type="hidden"
                          name="productId"
                          value={product.id}
                        />
                        <button
                          type="submit"
                          className="text-sm font-medium text-rose-600 transition hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
                          disabled={
                            isSubmitting && pendingProductId === product.id
                          }
                        >
                          {isSubmitting && pendingProductId === product.id
                            ? "Deleting..."
                            : "Delete"}
                        </button>
                      </fetcher.Form>
                      </div>
                    <p className="text-sm text-slate-500">
                      Handle: <span className="font-medium">{product.handle}</span>
                    </p>

                      <dl className="grid grid-cols-2 gap-3 text-sm text-slate-500">
                        <div>
                          <dt className="font-medium text-slate-600">
                            Total inventory
                          </dt>
                          <dd className="text-base font-semibold text-slate-900">
                            {getFormattedNumber(product.totalInventory ?? 0)}
                          </dd>
                        </div>
                        <div>
                          <dt className="font-medium text-slate-600">
                            Shopify ID
                          </dt>
                          <dd className="truncate text-slate-500">
                            {product.id}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
