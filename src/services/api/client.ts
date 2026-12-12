import axios, { AxiosError, AxiosInstance, AxiosRequestConfig } from "axios";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4001/api/v1";

export const DATA_MODE: "mock" | "api" =
  process.env.NEXT_PUBLIC_DATA_MODE === "mock" ? "mock" : "api";

export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  meta?: {
    page: number;
    limit: number;
    total: number;
  };
}

export class ApiClientError extends Error {
  status: number;
  code?: string;
  details?: unknown;

  constructor(message: string, status = 500, code?: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function expireClientSession(): void {
  if (typeof window === "undefined") return;
  sessionStorage.removeItem("pos_access_token");
  window.dispatchEvent(new Event("pos:auth-expired"));
}

function createApiClient(): AxiosInstance {
  const instance = axios.create({
    baseURL: API_BASE_URL,
    timeout: 15000,
    withCredentials: true, // Supports HttpOnly session cookies from backend
    headers: {
      "Content-Type": "application/json",
    },
  });

  instance.interceptors.request.use((config) => {
    if (typeof window !== "undefined") {
      const token = sessionStorage.getItem("pos_access_token");
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  });

  instance.interceptors.response.use(
    (response) => response,
    (error: AxiosError<{ message?: string; code?: string; errors?: unknown }>) => {
      const status = error.response?.status || 500;
      if (status === 401) expireClientSession();
      const message =
        error.response?.data?.message ||
        error.message ||
        "Network or server error occurred";
      return Promise.reject(
        new ApiClientError(message, status, error.response?.data?.code, error.response?.data?.errors)
      );
    }
  );

  return instance;
}

export const apiClient = createApiClient();

export async function requestApi<T>(config: AxiosRequestConfig): Promise<T> {
  const response = await apiClient.request<ApiResponse<T>>(config);
  return response.data.data;
}
