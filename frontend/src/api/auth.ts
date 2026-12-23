import { apiRequest } from "./client";
import type { TokenResponse, User } from "../types/auth";

export function registerUser(email: string, password: string): Promise<User> {
  return apiRequest<User>("/api/auth/register", {
    method: "POST",
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      password,
    }),
    skipAuthHandler: true,
  });
}

export function loginUser(
  email: string,
  password: string,
): Promise<TokenResponse> {
  // FastAPI OAuth2PasswordRequestForm expects form-encoded username + password
  const formBody = new URLSearchParams();
  formBody.append("username", email.trim().toLowerCase());
  formBody.append("password", password);

  return apiRequest<TokenResponse>("/api/auth/login", {
    method: "POST",
    body: formBody,
    skipAuthHandler: true,
  });
}

export function fetchCurrentUser(): Promise<User> {
  return apiRequest<User>("/api/auth/me");
}
