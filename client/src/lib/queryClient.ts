import { QueryClient, QueryFunction } from "@tanstack/react-query";

async function throwIfResNotOk(res: Response) {
  if (!res.ok) {
    const responseText = await res.text();

    let message =
      responseText ||
      res.statusText ||
      "Request failed";

    try {
      const errorData = JSON.parse(responseText);

      if (typeof errorData?.message === "string") {
        message = errorData.message;
      } else if (typeof errorData?.error === "string") {
        message = errorData.error;
      }
    } catch {
      // Preserve the original message for non-JSON responses
    }

    throw new Error(`${res.status}: ${message}`);
  }
}

export function getUserFriendlyErrorMessage(
  error: unknown
): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Something went wrong. Please try again.";

  return message.replace(/^[45]\d{2}:\s*/, "").trim()
    || "Something went wrong. Please try again.";
}

export async function apiRequest<T = any>(
  methodOrUrl: string,
  urlOrData?: any,
  data?: any,
  customOptions: Partial<RequestInit> = {}
): Promise<T> {
  // Handle both usage patterns:
  // 1. apiRequest('DELETE', '/api/incomes/123')
  // 2. apiRequest('/api/incomes/123', { method: 'DELETE' })
  let method: string;
  let url: string;
  let bodyData: any = data;
  
  if (urlOrData && typeof urlOrData === 'object' && urlOrData.method) {
    // Pattern 2: first param is URL, second is options object with method
    method = urlOrData.method;
    url = methodOrUrl;
    bodyData = urlOrData.data || undefined;
  } else {
    // Pattern 1: first param is method, second is URL
    method = methodOrUrl;
    url = urlOrData;
    bodyData = data;
  }
  
  const defaultOptions: RequestInit = {
    method,
    headers: {
      'Content-Type': 'application/json',
    },
    credentials: 'include',
    body: bodyData ? JSON.stringify(bodyData) : undefined
  };
  
  const fetchOptions = {
    ...defaultOptions,
    ...customOptions,
    headers: {
      ...defaultOptions.headers,
      ...(customOptions.headers || {}),
    },
  };
  
  console.log(`Making ${method} request to ${url}`);
  
  try {
    const res = await fetch(url, fetchOptions);
    await throwIfResNotOk(res);
    
    // Automatically invalidate related query caches based on the URL
    if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method)) {
      const endpoint = url.split('?')[0];
      const basePath = endpoint.split('/').slice(0, -1).join('/') || endpoint;
      
      // Invalidate both the specific endpoint and any collection endpoints
      await queryClient.invalidateQueries({ queryKey: [endpoint] });
      await queryClient.invalidateQueries({ queryKey: [basePath] });
      
      // Always invalidate dashboard summary when modifying data
      await queryClient.invalidateQueries({ queryKey: ['/api/dashboard/summary'] });
      
      // Refresh transaction history after financial modifications
      if (
        endpoint.startsWith('/api/transactions') ||
        endpoint.startsWith('/api/incomes') ||
        endpoint.startsWith('/api/expenses') ||
        endpoint.startsWith('/api/bills') ||
        endpoint.startsWith('/api/debts') ||
        endpoint.startsWith('/api/vault-goals') ||
        endpoint.startsWith('/api/vault-transactions')
      ) {
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: ['/api/transactions']
          }),
          queryClient.invalidateQueries({
            queryKey: ['/api/transactions/recent']
          }),
          queryClient.invalidateQueries({
            queryKey: ['/api/transactions/monthly']
          }),
          queryClient.invalidateQueries({
            queryKey: ['/api/vault-transactions']
          })
        ]);
      }
    }
    
    // Check if there's actually content to parse
    const contentType = res.headers.get('content-type');
    
    // If there's no content (like with 204) or it's not JSON, return empty object
    if (res.status === 204 || !contentType || !contentType.includes('application/json')) {
      return {} as T;
    }
    
    // Otherwise parse the JSON response
    return res.json() as Promise<T>;
  } catch (error) {
    console.error("API request failed:", error);
    throw error;
  }
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
  on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
  ({ on401: unauthorizedBehavior }) =>
  async ({ queryKey }) => {
    console.log(`Fetching: ${queryKey[0]}`);
    
    try {
      const res = await fetch(queryKey[0] as string, {
        credentials: "include",
        headers: {
          'Accept': 'application/json',
          'Cache-Control': 'no-cache, no-store'
        }
      });
      
      console.log(`Response status for ${queryKey[0]}: ${res.status}`);

      if (unauthorizedBehavior === "returnNull" && res.status === 401) {
        console.log(`Auth check failed (401) for ${queryKey[0]}, returning null as configured`);
        return null;
      }

      await throwIfResNotOk(res);
      return await res.json();
    } catch (error) {
      console.error(`Error fetching ${queryKey[0]}:`, error);
      throw error;
    }
  };

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: getQueryFn({ on401: "throw" }),
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      retry: false,
    },
    mutations: {
      retry: false,
    },
  },
});
