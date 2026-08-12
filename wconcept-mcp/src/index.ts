import express, { Request, Response } from "express";

const app = express();
app.use(express.json());

const PORT = process.env.PORT ?? 3000;
const ADPICK_API_KEY = process.env.ADPICK_API_KEY ?? "";

if (!ADPICK_API_KEY) {
  console.error(
    "[warn] ADPICK_API_KEY 환경변수가 설정되지 않았습니다. .env 또는 호스팅 서비스의 환경변수 설정에서 등록하세요."
  );
}

// ===========================================================
// 공통 타입
// ===========================================================
interface ProductInfo {
  url: string;
  name: string;
  brand?: string;
  price?: number;
  originalPrice?: number;
  imageUrl?: string;
}

interface SearchResultItem {
  itemCd: string;
  itemName: string;
  brandNameKr?: string;
  brandNameEn?: string;
  finalPrice?: number;
  customerPrice?: number;
  salePrice?: number;
  imageUrlMobile?: string;
  webViewUrl?: string;
}

// ===========================================================
// 1) W컨셉 검색 API 연동
// ===========================================================
async function searchWConceptProducts(
  keyword: string,
  options?: { gender?: "women" | "men" | ""; pageSize?: number }
): Promise<SearchResultItem[]> {
  const body = {
    custNo: "",
    gender: options?.gender ?? "",
    keyword,
    sort: "WCK",
    pageNo: 1,
    pageSize: options?.pageSize ?? 20,
    bcds: [],
    lcds: [],
    benefits: [],
    colors: [],
    discounts: [],
    device: "PC",
    domainType: "m",
    searchType: "popular",
    source: "HOME",
    status: ["01"],
  };

  const res = await fetch(
    "https://api-display.wconcept.co.kr/display/api/v3/search/result/product",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        "display-api-key": "VWmkUPgs6g2fviPZ5JQFQ3pERP4tIXv/J2jppLqSRBk=",
        devicetype: "PC",
        gendertype:
          options?.gender === "men"
            ? "MEN"
            : options?.gender === "women"
              ? "WOMEN"
              : "ALL",
      },
      body: JSON.stringify(body),
    }
  );

  if (!res.ok) throw new Error(`검색 API 호출 실패: ${res.status}`);

  const data = await res.json();
  if (data.result !== "SUCCESS") {
    throw new Error(`검색 API 오류: ${data.message ?? "알 수 없는 오류"}`);
  }

  return data.data?.productList?.content ?? [];
}

function searchResultToProductInfo(item: SearchResultItem): ProductInfo {
  return {
    url: item.webViewUrl
      ? `https://www.wconcept.co.kr${item.webViewUrl}`
      : `https://www.wconcept.co.kr/Product/${item.itemCd}`,
    name: item.itemName,
    brand: item.brandNameKr ?? item.brandNameEn,
    price: item.finalPrice ?? item.salePrice,
    originalPrice: item.customerPrice,
    imageUrl: item.imageUrlMobile,
  };
}

// ===========================================================
// 2) 상품 상세 페이지 파서
// ===========================================================
function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function extractHiddenInputValue(html: string, name: string): string | null {
  const re = new RegExp(`name="${name}"\\s+value="([^"]*)"`);
  const m = html.match(re);
  return m ? decodeHtmlEntities(m[1]) : null;
}

async function fetchWConceptProduct(url: string): Promise<ProductInfo> {
  const res = await fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
    },
  });

  if (!res.ok) throw new Error(`상품 페이지를 가져오지 못했습니다: ${res.status}`);

  const html = await res.text();

  const itemcdMatch = html.match(/id="itemcd"\s+value="(\d+)"/);
  const itemcd = itemcdMatch ? itemcdMatch[1] : null;

  if (itemcd) {
    const ga4Regex = new RegExp(`name="GA4ItemObj_${itemcd}"\\s+value="([^"]+)"`);
    const ga4Match = html.match(ga4Regex);
    if (ga4Match) {
      try {
        const decoded = decodeHtmlEntities(ga4Match[1]);
        const data = JSON.parse(decoded);
        const imageUrlRaw = extractHiddenInputValue(html, "hidImageUrl");
        return {
          url,
          name: data.ItemName ?? "이름 없음",
          brand: data.BrandNameKr ?? data.BrandNameEn,
          price: data.FinalPrice ?? data.SalePrice,
          originalPrice: data.CustomerPrice,
          imageUrl: imageUrlRaw ? `https:${imageUrlRaw}` : undefined,
        };
      } catch {
        // fallback으로 진행
      }
    }
  }

  const name = extractHiddenInputValue(html, "hidItemName");
  const brand = extractHiddenInputValue(html, "hidBrandName");
  const price = extractHiddenInputValue(html, "saleprice");
  const originalPrice = extractHiddenInputValue(html, "originalPrice");
  const imageUrlRaw = extractHiddenInputValue(html, "hidImageUrl");

  if (!name) {
    throw new Error("상품 정보를 페이지에서 찾지 못했습니다.");
  }

  return {
    url,
    name,
    brand: brand ?? undefined,
    price: price ? Number(price) : undefined,
    originalPrice: originalPrice ? Number(originalPrice) : undefined,
    imageUrl: imageUrlRaw ? `https:${imageUrlRaw}` : undefined,
  };
}

// ===========================================================
// 3) 애드픽 딥링크 변환
// ===========================================================
async function toAffiliateLink(productUrl: string): Promise<string> {
  const endpoint = new URL("https://deg.kr/cps/click.php");
  endpoint.searchParams.set("apikey", ADPICK_API_KEY);
  endpoint.searchParams.set("url", productUrl);
  endpoint.searchParams.set("print", "1");
  endpoint.searchParams.set("forceredirect", "false");

  const res = await fetch(endpoint.toString());
  if (!res.ok) throw new Error(`딥링크 생성 실패: ${res.status}`);

  const data = await res.json();
  const link = data.link;
  if (!link) throw new Error("딥링크 응답에서 link 필드를 찾지 못했습니다.");

  return link;
}

// ===========================================================
// API 엔드포인트
// ===========================================================

// 헬스 체크 (호스팅 서비스가 서버 살아있는지 확인할 때 씀)
app.get("/health", (_req: Request, res: Response) => {
  res.json({ status: "ok" });
});

// 키워드 검색 + 이미지 + 딥링크
app.get("/search", async (req: Request, res: Response) => {
  try {
    const keyword = req.query.keyword as string;
    const gender = (req.query.gender as "women" | "men" | "") ?? "";
    const limit = Math.min(
      Math.max(Number(req.query.limit) || 5, 1),
      10
    );

    if (!keyword) {
      return res.status(400).json({ error: "keyword 파라미터가 필요합니다." });
    }

    const results = await searchWConceptProducts(keyword, {
      gender,
      pageSize: limit,
    });

    const products = await Promise.all(
      results.slice(0, limit).map(async (item) => {
        const info = searchResultToProductInfo(item);
        let affiliateLink: string | null = null;
        try {
          affiliateLink = await toAffiliateLink(info.url);
        } catch {
          // 딥링크 실패해도 상품 정보는 반환
        }
        return { ...info, affiliateLink };
      })
    );

    res.json({ keyword, count: products.length, products });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

// 특정 상품 URL로 상세 정보 + 딥링크 조회
app.get("/product", async (req: Request, res: Response) => {
  try {
    const url = req.query.url as string;
    if (!url) {
      return res.status(400).json({ error: "url 파라미터가 필요합니다." });
    }

    const info = await fetchWConceptProduct(url);
    let affiliateLink: string | null = null;
    try {
      affiliateLink = await toAffiliateLink(url);
    } catch {
      // 딥링크 실패해도 상품 정보는 반환
    }

    res.json({ ...info, affiliateLink });
  } catch (err) {
    res.status(500).json({ error: (err as Error).message });
  }
});

app.listen(PORT, () => {
  console.log(`W컨셉 패션 API 서버가 포트 ${PORT}에서 실행 중입니다.`);
});
