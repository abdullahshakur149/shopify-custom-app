export type ShopifyProductStatus = "ACTIVE" | "DRAFT" | "ARCHIVED" | (string & {});

export interface ShopifyProductImage {
  edges: Array<{
    node: {
      url: string;
      altText: string | null;
    };
  }>;
}

export interface ShopifyProduct {
  id: string;
  title: string;
  status: ShopifyProductStatus;
  totalInventory: number;
  handle: string;
  images: ShopifyProductImage;
}

export interface ShopifyProductsQueryResponse {
  data: {
    products: {
      edges: Array<{
        node: ShopifyProduct;
      }>;
    };
  };
}

